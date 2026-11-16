import { useEffect, useRef, useState } from "react";
import { Loader2, Lock, MessageCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input, Skeleton } from "@/components/ui/primitives";
import { MemberAvatar } from "@/components/requests/bits";
import { useSession } from "@/context/session";
import { useMessages, useSendMessage } from "@/hooks/queries";
import { cn, firstName, timeAgo } from "@/lib/utils";
import type { RequestView } from "@/types";

const PROMPTS = ["I can buy it 🙋", "When should we buy it?", "Pickup at the kitchen?", "How should we split it?", "I've paid you 💸"];

export function RequestChat({ request: r, isMember }: { request: RequestView; isMember: boolean }) {
  const { user } = useSession();
  const { data: messages, isPending } = useMessages(r.id, isMember);
  const send = useSendMessage(r.id);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const people = new Map(r.participants.map((p) => [p.user_id, p.profile]));

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages?.length]);

  const submit = (body: string) => {
    if (!body.trim()) return;
    send.mutate(body, { onSuccess: () => setText("") });
  };

  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b px-5 py-3.5">
        <h2 className="flex items-center gap-2 font-semibold">
          <MessageCircle className="size-4 text-primary" /> Group chat
        </h2>
        <span className="text-xs text-muted-foreground">{r.participants.length} members</span>
      </div>

      {!isMember ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
          <Lock className="size-5" />
          Join this request to chat with the group about who buys it, pickup and payment.
        </div>
      ) : (
        <>
          <div ref={listRef} className="max-h-[420px] min-h-48 space-y-3 overflow-y-auto px-5 py-4">
            {isPending ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-2/3" />
                <Skeleton className="ml-auto h-10 w-1/2" />
              </div>
            ) : messages?.length ? (
              messages.map((m) => {
                const mine = m.user_id === user.id;
                const p = people.get(m.user_id);
                return (
                  <div key={m.id} className={cn("flex items-end gap-2 animate-in fade-in-0 slide-in-from-bottom-1", mine && "flex-row-reverse")}>
                    {p ? <MemberAvatar profile={p} className="size-7 text-[10px]" /> : <div className="size-7" />}
                    <div className={cn("max-w-[78%]", mine && "text-right")}>
                      <div className="mb-0.5 text-[11px] text-muted-foreground">
                        {mine ? "You" : p ? firstName(p.full_name) : "Former member"} · {timeAgo(m.created_at)}
                      </div>
                      <div className={cn("inline-block rounded-2xl px-3.5 py-2 text-left text-sm whitespace-pre-wrap", mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted")}>
                        {m.body}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">No messages yet. Say hi and decide who's buying!</p>
            )}
          </div>
          <div className="border-t p-3">
            <div className="scrollbar-none mb-2 flex gap-1.5 overflow-x-auto">
              {PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={send.isPending}
                  onClick={() => submit(p)}
                  className="shrink-0 cursor-pointer rounded-full border bg-card px-2.5 py-1 text-xs text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                >
                  {p}
                </button>
              ))}
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit(text);
              }}
            >
              <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message the group…" maxLength={1000} className="rounded-full" aria-label="Message" />
              <Button type="submit" size="icon" disabled={!text.trim() || send.isPending} aria-label="Send">
                {send.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              </Button>
            </form>
          </div>
        </>
      )}
    </Card>
  );
}
