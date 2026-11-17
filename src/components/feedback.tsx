/** Shared loading / error / not-found / empty states used by routes. */
import { type ErrorComponentProps, Link, useRouter } from "@tanstack/react-router";
import { AlertTriangle, Compass, Loader2, Lock } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/types";
import { Button } from "@/components/ui/button";
import { translateError } from "@/lib/notifications";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-3xl border border-dashed bg-card/50 px-6 py-12 text-center",
        className,
      )}
    >
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-accent text-primary [&_svg]:size-7" aria-hidden>
        {icon}
      </div>
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageLoading() {
  const { t } = useTranslation();
  return (
    <div className="grid min-h-[40vh] place-items-center text-muted-foreground">
      <Loader2 className="size-6 animate-spin" aria-hidden />
      <span className="sr-only" role="status">
        {t("app.loading")}
      </span>
    </div>
  );
}

export function PageNotFound() {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={<Compass />}
      title={t("notFound.title")}
      description={t("notFound.body")}
      action={
        <Button asChild>
          <Link to="/">{t("common.goHome")}</Link>
        </Button>
      }
    />
  );
}

/** Errors thrown by loaders/components. "Not found" from the backend means "no access" for Spaces. */
export function PageError({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  if (error instanceof ApiError && (error.code === "not_found" || error.code === "forbidden")) {
    const space = error.key === "spaceNotFound";
    return (
      <EmptyState
        icon={<Lock />}
        title={space ? t("spaces.noAccessTitle") : t("details.notFoundTitle")}
        description={space ? t("spaces.noAccessBody") : t("details.notFoundBody")}
        action={
          <Button asChild>
            <Link to="/spaces">{t("spaces.mySpaces")}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={<AlertTriangle />}
      title={t("common.error")}
      description={translateError(error, t)}
      action={
        <Button
          variant="outline"
          onClick={() => {
            reset();
            void router.invalidate();
          }}
        >
          {t("common.retry")}
        </Button>
      }
    />
  );
}
