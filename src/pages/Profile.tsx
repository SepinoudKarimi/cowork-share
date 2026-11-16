import { useState } from "react";
import { BellRing, Building2, Check, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Skeleton, Textarea } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/radix";
import { MemberAvatar, PageHeader } from "@/components/requests/bits";
import { useSession } from "@/context/session";
import { useMembers, usePrefs, useUpdatePrefs, useUpdateProfile } from "@/hooks/queries";
import { browserChannel } from "@/lib/push";
import { cn } from "@/lib/utils";
import type { NotificationPrefs } from "@/types";

const COLORS = ["#10b981", "#0ea5e9", "#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#eab308", "#14b8a6", "#64748b"];

const PREF_ROWS: { key: keyof NotificationPrefs; label: string; hint: string }[] = [
  { key: "new_requests", label: "New sharing requests", hint: "When someone in your space wants to split something" },
  { key: "joins", label: "Members joining or leaving", hint: "Activity on requests you're part of" },
  { key: "matched", label: "Fully matched", hint: "When 100% of an item is claimed" },
  { key: "purchases", label: "Purchases", hint: "Someone is buying, or a purchase is confirmed" },
  { key: "cancellations", label: "Cancellations & expirations", hint: "When a request you're in closes" },
  { key: "deadlines", label: "Upcoming deadlines", hint: "One hour before an open request's deadline" },
  { key: "messages", label: "Chat messages", hint: "New messages in your request chats" },
];

export function ProfilePage() {
  const { user, space } = useSession();
  const { data: members } = useMembers();
  const update = useUpdateProfile();
  const [form, setForm] = useState({ full_name: user.full_name, title: user.title, bio: user.bio, avatar_color: user.avatar_color });
  const dirty = form.full_name !== user.full_name || form.title !== user.title || form.bio !== user.bio || form.avatar_color !== user.avatar_color;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Profile" description="How coworkers see you, and what you hear about." />

      <Card>
        <CardHeader>
          <CardTitle>Personal information</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              update.mutate(form);
            }}
          >
            <div className="flex items-center gap-4">
              <MemberAvatar profile={form} className="size-16 text-xl" />
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, avatar_color: c }))}
                    className={cn("grid size-7 cursor-pointer place-items-center rounded-full transition hover:scale-110", form.avatar_color === c && "ring-2 ring-offset-2 ring-offset-card")}
                    style={{ backgroundColor: c, ["--tw-ring-color" as string]: c }}
                    aria-label={`Avatar color ${c}`}
                  >
                    {form.avatar_color === c && <Check className="size-4 text-white" />}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="fn">Full name</Label>
                <Input id="fn" value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} maxLength={60} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="title">What you do</Label>
                <Input id="title" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} maxLength={60} placeholder="e.g. Product designer" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bio">About / where to find you</Label>
              <Textarea id="bio" value={form.bio} onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))} maxLength={200} placeholder="Desk 14 by the window, usually in by 9." />
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={!dirty || update.isPending || !form.full_name.trim()}>
                {update.isPending && <Loader2 className="animate-spin" />} Save changes
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <NotificationPrefsCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="size-4 text-primary" /> {space.name}
          </CardTitle>
          <CardDescription>
            {space.city} · {members?.length ?? "…"} members. You only see and join requests from this space.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            {members?.map((m) => (
              <div key={m.id} className="flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-sm">
                <MemberAvatar profile={m} className="size-7 text-[10px]" />
                {m.full_name}
                {m.id === user.id && <span className="text-xs text-muted-foreground">(you)</span>}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {api.kind === "demo" && (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>Demo data</CardTitle>
            <CardDescription>
              Everything is stored in this browser. Open the app in a second tab and switch member from the avatar menu to try sharing between two people in real time.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              onClick={async () => {
                await api.signOut();
                window.location.assign("/");
              }}
            >
              <RefreshCw /> Reset sample data
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function NotificationPrefsCard() {
  const { data: prefs, isPending } = usePrefs();
  const update = useUpdatePrefs();
  const [perm, setPerm] = useState(browserChannel.permission());

  const toggleBrowser = async (on: boolean) => {
    if (on && perm !== "granted") {
      const ok = await browserChannel.requestPermission();
      setPerm(browserChannel.permission());
      if (!ok) {
        toast.error("Browser notifications are blocked. Allow them in your browser's site settings.");
        return;
      }
    }
    update.mutate({ browser_push: on });
    if (on) toast.success("Desktop notifications on", { description: "You'll get them while ShareBite is open in a background tab." });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Choose what lands in your notification center.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        {isPending || !prefs ? (
          <Skeleton className="h-64" />
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between gap-4 rounded-2xl bg-accent/60 p-4">
              <div className="flex gap-3">
                <BellRing className="mt-0.5 size-5 shrink-0 text-primary" />
                <div>
                  <div className="text-sm font-medium">Desktop notifications</div>
                  <div className="text-xs text-muted-foreground">
                    {perm === "unsupported" ? "Not supported in this browser." : perm === "denied" ? "Blocked in browser settings." : "Pop-ups when the app is in the background."}
                  </div>
                </div>
              </div>
              <Switch checked={prefs.browser_push && perm === "granted"} disabled={perm === "unsupported" || perm === "denied"} onCheckedChange={toggleBrowser} aria-label="Desktop notifications" />
            </div>
            {PREF_ROWS.map((row) => (
              <label key={row.key} className="flex cursor-pointer items-center justify-between gap-4 rounded-xl px-1 py-3 hover:bg-muted/40">
                <div>
                  <div className="text-sm font-medium">{row.label}</div>
                  <div className="text-xs text-muted-foreground">{row.hint}</div>
                </div>
                <Switch checked={prefs[row.key]} onCheckedChange={(v) => update.mutate({ [row.key]: v })} />
              </label>
            ))}
          </>
        )}
      </CardContent>
    </Card>
  );
}
