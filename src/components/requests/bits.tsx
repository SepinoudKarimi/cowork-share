import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Avatar, AvatarFallback } from "@/components/ui/radix";
import { formatPercent } from "@/i18n/format";
import { CATEGORIES, STATUSES } from "@/lib/categories";
import { pct } from "@/lib/share-math";
import { cn, initials } from "@/lib/utils";
import type { Category, ParticipantView, Profile, RequestStatus } from "@/types";

export function MemberAvatar({ profile, className }: { profile: Pick<Profile, "full_name" | "avatar_color">; className?: string }) {
  return (
    <Avatar className={className} title={profile.full_name}>
      <AvatarFallback style={{ backgroundColor: profile.avatar_color }} className="text-[0.7em]">
        {initials(profile.full_name)}
      </AvatarFallback>
    </Avatar>
  );
}

export function AvatarStack({ people, max = 4, size = "size-7" }: { people: Profile[]; max?: number; size?: string }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className="flex -space-x-2">
      {shown.map((p) => (
        <MemberAvatar key={p.id} profile={p} className={cn(size, "text-xs ring-2 ring-card")} />
      ))}
      {extra > 0 && (
        <div
          className={cn(
            size,
            "grid place-items-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground ring-2 ring-card",
          )}
        >
          +{extra}
        </div>
      )}
    </div>
  );
}

export function CategoryTile({
  category,
  image,
  className,
  iconClass = "size-7",
}: {
  category: Category;
  image?: string | null;
  className?: string;
  iconClass?: string;
}) {
  const c = CATEGORIES[category];
  const Icon = c.icon;
  if (image) return <img src={image} alt="" className={cn("rounded-2xl object-cover", className)} />;
  return (
    <div className={cn("grid place-items-center rounded-2xl bg-gradient-to-br", c.tile, className)}>
      <Icon className={cn(iconClass, c.text)} strokeWidth={1.75} />
    </div>
  );
}

export function CategoryBadge({ category }: { category: Category }) {
  const { t } = useTranslation();
  const c = CATEGORIES[category];
  const Icon = c.icon;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
      <Icon className={cn("size-3.5", c.text)} /> {t(`category.${category}`)}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: RequestStatus; className?: string }) {
  const { t } = useTranslation();
  const s = STATUSES[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
        s.className,
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", s.dot, status === "open" && "animate-pulse")} />
      {t(`status.${status}`)}
    </span>
  );
}

/** Segmented bar: one colored segment per participant, remainder in a dashed track. */
export function ShareBar({
  participants,
  totalUnits,
  className,
  highlightUserId,
}: {
  participants: ParticipantView[];
  totalUnits: number;
  className?: string;
  highlightUserId?: string;
}) {
  return (
    <div className={cn("flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted", className)}>
      {participants.map((p) => (
        <div
          key={p.user_id}
          title={`${p.profile.full_name}: ${formatPercent(pct(p.units, totalUnits))}`}
          className={cn(
            "h-full transition-all duration-500 ease-out first:rounded-s-full",
            highlightUserId && p.user_id !== highlightUserId && "opacity-60",
          )}
          style={{ width: `${pct(p.units, totalUnits)}%`, backgroundColor: p.profile.avatar_color }}
        />
      ))}
    </div>
  );
}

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
        "flex flex-col items-center justify-center rounded-3xl border border-dashed bg-card/50 px-6 py-14 text-center",
        className,
      )}
    >
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-accent text-primary [&_svg]:size-7">{icon}</div>
      <h3 className="font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
