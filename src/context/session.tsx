import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Session } from "@/api";
import { SignInPage } from "@/pages/SignIn";
import { Loader2 } from "lucide-react";

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { data, isPending, error } = useQuery({ queryKey: ["session"], queryFn: () => api.getSession(), retry: false, staleTime: Infinity });

  if (isPending) {
    return (
      <div className="grid min-h-dvh place-items-center text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  }
  if (!data) return <SignInPage error={error instanceof Error ? error.message : null} />;
  return <SessionContext.Provider value={data}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside SessionProvider");
  return s;
}
