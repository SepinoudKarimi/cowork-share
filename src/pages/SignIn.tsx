import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Loader2, Mail } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "@/api";
import { LanguageMenu } from "@/components/LanguageSwitcher";
import { MemberAvatar } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import { Card, Input, Label } from "@/components/ui/primitives";
import { qk } from "@/hooks/queries";
import { safeRedirect } from "@/lib/redirect";

type OtpClient = {
  auth: { signInWithOtp: (o: { email: string; options: { emailRedirectTo: string } }) => Promise<{ error: { message: string } | null }> };
};

/** Shown when nobody is signed in: a member picker in demo mode, a magic-link form with Supabase. */
export function SignInPage() {
  const { t } = useTranslation();
  const { redirect } = useSearch({ from: "/sign-in" });
  const joining = redirect?.startsWith("/join");
  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-br from-emerald-50 to-teal-100 p-4 dark:from-emerald-950 dark:to-background">
      <Card className="w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{t("app.name")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{joining ? t("signIn.toJoin") : t("signIn.tagline")}</p>
          </div>
          <LanguageMenu />
        </div>
        {api.kind === "demo" ? <DemoSignIn redirect={safeRedirect(redirect)} /> : <EmailSignIn redirect={safeRedirect(redirect)} />}
      </Card>
    </div>
  );
}

function DemoSignIn({ redirect }: { redirect: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: members, isPending } = useQuery({ queryKey: qk.demoMembers, queryFn: () => api.listDemoMembers!() });
  return (
    <div className="mt-6">
      <h2 className="font-semibold">{t("signIn.demoTitle")}</h2>
      <p className="mb-4 text-sm text-muted-foreground">{t("signIn.demoBody")}</p>
      {isPending ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" aria-hidden />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {members?.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={async () => {
                  await api.switchUser!(m.id);
                  await qc.resetQueries();
                  await navigate({ to: redirect });
                }}
                className="flex w-full cursor-pointer items-center gap-3 rounded-xl border bg-card p-2.5 text-start transition hover:border-primary/50 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <MemberAvatar profile={m} className="size-8 text-xs" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium" dir="auto">
                    {m.full_name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground" dir="auto">
                    {m.title}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmailSignIn({ redirect }: { redirect: string }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    const client = (api as unknown as { client?: OtpClient }).client;
    if (!client) {
      setMessage(t("signIn.notConfigured"));
      setState("error");
      return;
    }
    const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}${redirect}` } });
    if (error) {
      setMessage(error.message);
      setState("error");
    } else setState("sent");
  };

  return state === "sent" ? (
    <div className="mt-6 rounded-xl bg-accent p-4 text-sm" role="status">
      <Mail className="mb-2 size-5 text-primary" aria-hidden />
      {t("signIn.checkEmail", { email })}
    </div>
  ) : (
    <form onSubmit={send} className="mt-6 space-y-3">
      <Label htmlFor="email">{t("signIn.email")}</Label>
      <Input
        id="email"
        type="email"
        dir="ltr"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder={t("signIn.emailPlaceholder")}
        aria-describedby={message ? "email-error" : undefined}
      />
      {message && (
        <p id="email-error" className="text-xs text-destructive" role="alert">
          {message}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={state === "sending"}>
        {state === "sending" && <Loader2 className="animate-spin" />} {t("signIn.sendLink")}
      </Button>
    </form>
  );
}
