import { Loader2, Lock, MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import { Card, Input, Skeleton } from "@/components/ui/primitives";
import { useSession } from "@/context/session";
import { useMessages, useSendMessage } from "@/hooks/queries";
import { cn, firstName, timeAgo } from "@/lib/utils";
import type { RequestView } from "@/types";

const PROMPTS = ["buy", "when", "pickup", "split", "paid"] as const;

export function RequestChat({ request: r, isMember }: { request: RequestView; isMember: boolean }) {
  const { t } = useTranslation();
  const { user } = useSession();
  const { data: messages, isPending } = useMessages(r.id, isMember);
  const send = useSendMessage(r.id);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const people = new Map(r.participants.map((p) => [p.user_id, p.profile]));

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll to the newest message whenever one arrives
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
          <MessageCircle className="size-4 text-primary" /> {t("chat.title")}
        </h2>
        <span className="text-xs text-muted-foreground">{t("common.members", { count: r.participants.length })}</span>
      </div>

      {!isMember ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
          <Lock className="size-5" />
          {t("chat.locked")}
        </div>
      ) : (
        <>
          <div ref={listRef} className="max-h-[420px] min-h-48 space-y-3 overflow-y-auto px-5 py-4">
            {isPending ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-2/3" />
                <Skeleton className="ms-auto h-10 w-1/2" />
              </div>
            ) : messages?.length ? (
              messages.map((m) => {
                const mine = m.user_id === user.id;
                const p = people.get(m.user_id);
                return (
                  <div
                    key={m.id}
                    className={cn("flex items-end gap-2 animate-in fade-in-0 slide-in-from-bottom-1", mine && "flex-row-reverse")}
                  >
                    {p ? <MemberAvatar profile={p} className="size-7 text-[10px]" /> : <div className="size-7" />}
                    <div className={cn("max-w-[78%]", mine && "text-end")}>
                      <div className="mb-0.5 text-[11px] text-muted-foreground">
                        {mine ? t("common.you") : p ? firstName(p.full_name) : t("common.formerMember")} · {timeAgo(m.created_at)}
                      </div>
                      <div
                        className={cn(
                          "inline-block rounded-2xl px-3.5 py-2 text-start text-sm whitespace-pre-wrap",
                          mine ? "rounded-ee-md bg-primary text-primary-foreground" : "rounded-es-md bg-muted",
                        )}
                        dir="auto"
                      >
                        {m.body}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">{t("chat.empty")}</p>
            )}
          </div>
          <div className="border-t p-3">
            <div className="scrollbar-none mb-2 flex gap-1.5 overflow-x-auto">
              {PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={send.isPending}
                  onClick={() => submit(t(`chat.prompts.${p}`))}
                  className="shrink-0 cursor-pointer rounded-full border bg-card px-2.5 py-1 text-xs text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                >
                  {t(`chat.prompts.${p}`)}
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
              <Input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t("chat.placeholder")}
                maxLength={1000}
                className="rounded-full"
                aria-label={t("chat.label")}
                dir="auto"
              />
              <Button type="submit" size="icon" disabled={!text.trim() || send.isPending} aria-label={t("chat.send")}>
                {send.isPending ? <Loader2 className="animate-spin" /> : <Send className="rtl:-scale-x-100" />}
              </Button>
            </form>
          </div>
        </>
      )}
    </Card>
  );
}
