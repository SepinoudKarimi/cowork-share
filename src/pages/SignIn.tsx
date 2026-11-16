import { useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Card, Input, Label } from "@/components/ui/primitives";

/** Shown only with the Supabase backend when nobody is signed in (magic-link login). */
export function SignInPage({ error }: { error: string | null }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState(error);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    const client = (api as unknown as { client?: { auth: { signInWithOtp: (o: { email: string; options: { emailRedirectTo: string } }) => Promise<{ error: { message: string } | null }> } } }).client;
    if (!client) {
      setMessage("Sign-in is only needed when Supabase is configured.");
      setState("error");
      return;
    }
    const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
    if (error) {
      setMessage(error.message);
      setState("error");
    } else setState("sent");
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-br from-emerald-50 to-teal-100 p-4 dark:from-emerald-950 dark:to-background">
      <Card className="w-full max-w-sm p-6">
        <h1 className="text-2xl font-bold tracking-tight">ShareBite</h1>
        <p className="mt-1 text-sm text-muted-foreground">Buy together with your coworking space.</p>
        {state === "sent" ? (
          <div className="mt-6 rounded-xl bg-accent p-4 text-sm">
            <Mail className="mb-2 size-5 text-primary" />
            Check <b>{email}</b> for a sign-in link.
          </div>
        ) : (
          <form onSubmit={send} className="mt-6 space-y-3">
            <Label htmlFor="email">Work email</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
            {message && <p className="text-xs text-destructive">{message}</p>}
            <Button type="submit" className="w-full" disabled={state === "sending"}>
              {state === "sending" && <Loader2 className="animate-spin" />} Email me a sign-in link
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
