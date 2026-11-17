/**
 * TanStack Query: query-option factories (shared by route loaders and components) and mutations.
 * Route loaders call `queryClient.ensureQueryData(xxxQuery(...))`, so pages render with data already cached.
 */
import { type QueryClient, queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api";
import type { CreateInviteInput, FavoriteInput } from "@/api/types";
import i18n from "@/i18n";
import { translateError } from "@/lib/notifications";
import type {
  CreateRequestInput,
  CreateSpaceInput,
  NotificationPrefs,
  Profile,
  RequestView,
  SpaceNotificationLevel,
  SpaceRole,
} from "@/types";

export const qk = {
  session: ["session"] as const,
  spaces: ["spaces"] as const,
  space: (id: string) => ["space", id] as const,
  discover: ["discover"] as const,
  requests: (spaceId: string) => ["requests", spaceId] as const,
  allRequests: ["requests", "*all"] as const,
  request: (id: string) => ["request", id] as const,
  messages: (id: string) => ["messages", id] as const,
  activity: (spaceId: string) => ["activity-feed", spaceId] as const,
  notifications: ["notifications"] as const,
  prefs: ["prefs"] as const,
  spaceLevels: ["space-levels"] as const,
  favorites: ["favorites"] as const,
  demoMembers: ["demo-members"] as const,
};

/* ───────────── Query options ───────────── */

export const sessionQuery = queryOptions({
  queryKey: qk.session,
  queryFn: () => api.getSession(),
  staleTime: Number.POSITIVE_INFINITY,
  retry: false,
});
export const spacesQuery = queryOptions({ queryKey: qk.spaces, queryFn: () => api.listMySpaces() });
export const spaceQuery = (id: string) => queryOptions({ queryKey: qk.space(id), queryFn: () => api.getSpace(id), retry: false });
export const discoverQuery = queryOptions({ queryKey: qk.discover, queryFn: () => api.listDiscoverableSpaces() });
export const requestsQuery = (spaceId: string) =>
  queryOptions({ queryKey: qk.requests(spaceId), queryFn: () => api.listRequests(spaceId) });
export const allRequestsQuery = queryOptions({ queryKey: qk.allRequests, queryFn: () => api.listAllRequests() });
export const requestQuery = (id: string) => queryOptions({ queryKey: qk.request(id), queryFn: () => api.getRequest(id), retry: false });
export const notificationsQuery = queryOptions({ queryKey: qk.notifications, queryFn: () => api.listNotifications() });
export const prefsQuery = queryOptions({ queryKey: qk.prefs, queryFn: () => api.getPrefs() });
export const spaceLevelsQuery = queryOptions({ queryKey: qk.spaceLevels, queryFn: () => api.listSpaceLevels() });
export const favoritesQuery = queryOptions({ queryKey: qk.favorites, queryFn: () => api.listFavorites() });
export const activityFeedQuery = (spaceId: string) =>
  queryOptions({ queryKey: qk.activity(spaceId), queryFn: () => api.listSpaceActivity(spaceId) });

/* ───────────── Read hooks ───────────── */

/** The signed-in member. Only used below the `_app` route, whose guard guarantees a session. */
export function useSession() {
  const { data } = useQuery(sessionQuery);
  if (!data) throw new Error("useSession used without a session (route guard missing?)");
  return data;
}

export const useSpaces = () => useQuery(spacesQuery);
export const useSpace = (id: string) => useQuery(spaceQuery(id));
export const useRequests = (spaceId: string) => useQuery(requestsQuery(spaceId));
export const useAllRequests = () => useQuery(allRequestsQuery);
export const useRequest = (id: string) => useQuery(requestQuery(id));
export const useMessages = (id: string, enabled: boolean) =>
  useQuery({ ...queryOptions({ queryKey: qk.messages(id), queryFn: () => api.listMessages(id) }), enabled });
export const useNotifications = () => useQuery(notificationsQuery);
export const usePrefs = () => useQuery(prefsQuery);
export const useSpaceLevels = () => useQuery(spaceLevelsQuery);
export const useFavorites = () => useQuery(favoritesQuery);
export const useDiscover = () => useQuery(discoverQuery);
export const useActivityFeed = (spaceId: string) => useQuery(activityFeedQuery(spaceId));

export function useUnreadCount(spaceId?: string) {
  const { data } = useNotifications();
  return data?.filter((n) => !n.read && (!spaceId || n.space_id === spaceId)).length ?? 0;
}

/* ───────────── Mutations ───────────── */

const onError = (e: unknown) => toast.error(translateError(e, i18n.t));

/** Put a fresh request into the detail cache and refresh lists that contain it. */
function storeRequest(qc: QueryClient, r: RequestView) {
  qc.setQueryData(qk.request(r.id), r);
  qc.setQueryData<RequestView[]>(qk.requests(r.space_id), (list) => {
    if (!list) return list;
    const i = list.findIndex((x) => x.id === r.id);
    return i === -1 ? [r, ...list] : list.map((x) => (x.id === r.id ? r : x));
  });
  void qc.invalidateQueries({ queryKey: ["requests"] });
  void qc.invalidateQueries({ queryKey: qk.spaces });
  void qc.invalidateQueries({ queryKey: qk.activity(r.space_id) });
}

function useRequestMutation<V extends { id: string }>(fn: (v: V) => Promise<RequestView>, success?: (r: RequestView, v: V) => void) {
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
      void qc.invalidateQueries({ queryKey: qk.request(v.id) });
    },
  });
}

export function useCreateRequest(spaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRequestInput) => api.createRequest(spaceId, input),
    onSuccess: (r) => storeRequest(qc, r),
    onError,
  });
}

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
    mutationFn: (spaceId?: string) => api.markAllNotificationsRead(spaceId),
    onMutate: (spaceId) =>
      qc.setQueryData(qk.notifications, (l: { read: boolean; space_id: string | null }[] | undefined) =>
        l?.map((n) => (!spaceId || n.space_id === spaceId ? { ...n, read: true } : n)),
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.notifications }),
  });
}

export function useUpdatePrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<NotificationPrefs>) => api.updatePrefs(patch),
    onMutate: (patch) => qc.setQueryData<NotificationPrefs>(qk.prefs, (p) => (p ? { ...p, ...patch } : p)),
    onSuccess: (p) => qc.setQueryData(qk.prefs, p),
    onError: (e) => {
      onError(e);
      void qc.invalidateQueries({ queryKey: qk.prefs });
    },
  });
}

export function useSetSpaceLevel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ spaceId, level }: { spaceId: string; level: SpaceNotificationLevel }) => api.setSpaceLevel(spaceId, level),
    onMutate: ({ spaceId, level }) =>
      qc.setQueryData<Record<string, SpaceNotificationLevel>>(qk.spaceLevels, (m) => ({ ...(m ?? {}), [spaceId]: level })),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.spaceLevels }),
    onError,
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Pick<Profile, "full_name" | "title" | "bio" | "avatar_color" | "locale">>) => api.updateProfile(patch),
    onSuccess: (user) => {
      qc.setQueryData(qk.session, { user });
      toast.success(i18n.t("profile.saved"));
      return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "session" });
    },
    onError,
  });
}

/* Favorites */
export function useSaveFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FavoriteInput) => api.saveFavorite(input),
    onSuccess: () => {
      toast.success(i18n.t("favorites.saved"));
      return qc.invalidateQueries({ queryKey: qk.favorites });
    },
    onError,
  });
}
export function useDeleteFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteFavorite(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.favorites }),
    onError,
  });
}

/* Spaces */
function useSpaceMutation<V, R>(fn: (v: V) => Promise<R>, success?: (r: R, v: V) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r, v) => {
      await qc.invalidateQueries({ queryKey: qk.spaces });
      await qc.invalidateQueries({ queryKey: ["space"] });
      void qc.invalidateQueries({ queryKey: qk.discover });
      void qc.invalidateQueries({ queryKey: ["requests"] });
      success?.(r, v);
    },
    onError,
  });
}

export const useCreateSpace = () => useSpaceMutation((input: CreateSpaceInput) => api.createSpace(input));
export const useUpdateSpace = (spaceId: string) =>
  useSpaceMutation(
    (patch: Partial<CreateSpaceInput>) => api.updateSpace(spaceId, patch),
    () => toast.success(i18n.t("spaceSettings.saved")),
  );
export const useArchiveSpace = (spaceId: string) => useSpaceMutation((archived: boolean) => api.setSpaceArchived(spaceId, archived));
export const useDeleteSpace = () => useSpaceMutation((spaceId: string) => api.deleteSpace(spaceId));
export const useLeaveSpace = () => useSpaceMutation((spaceId: string) => api.leaveSpace(spaceId));
export const useJoinWithCode = () => useSpaceMutation((code: string) => api.joinWithCode(code));
export const useRequestToJoin = () => useSpaceMutation((spaceId: string) => api.requestToJoin(spaceId));
export const useCreateInvite = (spaceId: string) => useSpaceMutation((input: CreateInviteInput) => api.createInvite(spaceId, input));
export const useRevokeInvite = () =>
  useSpaceMutation(
    (inviteId: string) => api.revokeInvite(inviteId),
    () => toast(i18n.t("invites.revoked")),
  );
export const useDecideJoinRequest = () =>
  useSpaceMutation(({ id, approve }: { id: string; approve: boolean }) => api.decideJoinRequest(id, approve));
export const useSetMemberRole = (spaceId: string) =>
  useSpaceMutation(({ userId, role }: { userId: string; role: Exclude<SpaceRole, "owner"> }) => api.setMemberRole(spaceId, userId, role));
export const useRemoveMember = (spaceId: string) => useSpaceMutation((userId: string) => api.removeMember(spaceId, userId));
export const useTransferOwnership = (spaceId: string) => useSpaceMutation((userId: string) => api.transferOwnership(spaceId, userId));
