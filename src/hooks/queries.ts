import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api";
import { useSession } from "@/context/session";
import i18n from "@/i18n";
import { translateError } from "@/lib/notifications";
import type { CreateRequestInput, NotificationPrefs, Profile, RequestView } from "@/types";

export const qk = {
  session: ["session"] as const,
  requests: (spaceId: string) => ["requests", spaceId] as const,
  request: (id: string) => ["request", id] as const,
  messages: (id: string) => ["messages", id] as const,
  notifications: ["notifications"] as const,
  members: (spaceId: string) => ["members", spaceId] as const,
  prefs: ["prefs"] as const,
};

export function useRequests() {
  const { space } = useSession();
  return useQuery({ queryKey: qk.requests(space.id), queryFn: () => api.listRequests(space.id) });
}

export function useRequest(id: string) {
  return useQuery({ queryKey: qk.request(id), queryFn: () => api.getRequest(id), retry: false });
}

export function useMessages(id: string, enabled: boolean) {
  return useQuery({ queryKey: qk.messages(id), queryFn: () => api.listMessages(id), enabled });
}

export function useNotifications() {
  return useQuery({ queryKey: qk.notifications, queryFn: () => api.listNotifications() });
}

export function useUnreadCount() {
  const { data } = useNotifications();
  return data?.filter((n) => !n.read).length ?? 0;
}

export function useMembers() {
  const { space } = useSession();
  return useQuery({ queryKey: qk.members(space.id), queryFn: () => api.listMembers(space.id), staleTime: 60_000 });
}

export function usePrefs() {
  return useQuery({ queryKey: qk.prefs, queryFn: () => api.getPrefs() });
}

/** Put a fresh request into both the detail cache and the list cache. */
function storeRequest(qc: QueryClient, r: RequestView) {
  qc.setQueryData(qk.request(r.id), r);
  qc.setQueryData<RequestView[]>(qk.requests(r.space_id), (list) => {
    if (!list) return list;
    const i = list.findIndex((x) => x.id === r.id);
    return i === -1 ? [r, ...list] : list.map((x) => (x.id === r.id ? r : x));
  });
  void qc.invalidateQueries({ queryKey: ["requests"] });
}

const onError = (e: unknown) => toast.error(translateError(e, i18n.t));

function useRequestMutation<V>(fn: (v: V) => Promise<RequestView>, success?: (r: RequestView, v: V) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      storeRequest(qc, r);
      success?.(r, v);
    },
    onError: (e, v) => {
      onError(e);
      // The server state probably changed under us (e.g. someone else joined) — refresh it.
      const id = (v as { id?: string })?.id;
      if (id) void qc.invalidateQueries({ queryKey: qk.request(id) });
    },
  });
}

export const useCreateRequest = () => {
  const { space } = useSession();
  return useRequestMutation((input: CreateRequestInput) => api.createRequest(space.id, input));
};

export const useJoinRequest = () => useRequestMutation(({ id, units }: { id: string; units: number }) => api.joinRequest(id, units));
export const useLeaveRequest = () =>
  useRequestMutation(
    ({ id }: { id: string }) => api.leaveRequest(id),
    () => toast(i18n.t("actions.toastLeft")),
  );
export const useStartPurchase = () =>
  useRequestMutation(
    ({ id }: { id: string }) => api.startPurchase(id),
    () => toast.success(i18n.t("actions.toastBuyer")),
  );
export const useCompletePurchase = () =>
  useRequestMutation(
    ({ id, cents, note }: { id: string; cents: number; note: string | null }) => api.completePurchase(id, cents, note),
    () => toast.success(i18n.t("actions.toastCompleted")),
  );
export const useCancelRequest = () =>
  useRequestMutation(
    ({ id }: { id: string }) => api.cancelRequest(id),
    () => toast(i18n.t("actions.toastCancelled")),
  );
export const useSetPaid = () =>
  useRequestMutation(({ id, userId, paid }: { id: string; userId: string; paid: boolean }) => api.setPaid(id, userId, paid));

export function useSendMessage(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.sendMessage(requestId, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.messages(requestId) }),
    onError,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onMutate: (id) =>
      qc.setQueryData(qk.notifications, (l: { id: string; read: boolean }[] | undefined) =>
        l?.map((n) => (n.id === id ? { ...n, read: true } : n)),
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.notifications }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onMutate: () => qc.setQueryData(qk.notifications, (l: { read: boolean }[] | undefined) => l?.map((n) => ({ ...n, read: true }))),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.notifications }),
  });
}

export function useUpdatePrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<NotificationPrefs>) => api.updatePrefs(patch),
    onSuccess: (p) => qc.setQueryData(qk.prefs, p),
    onError,
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Pick<Profile, "full_name" | "title" | "bio" | "avatar_color" | "locale">>) => api.updateProfile(patch),
    onSuccess: () => {
      toast.success(i18n.t("profile.saved"));
      return qc.invalidateQueries();
    },
    onError,
  });
}
