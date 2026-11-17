import { cn } from "@/lib/utils";
import type { Space } from "@/types";

/** Emoji on a coloured tile (or the cover image) — readable in every language and theme. */
export function SpaceAvatar({
  space,
  className,
}: {
  space: Pick<Space, "emoji" | "color" | "name"> & { cover_url?: string | null };
  className?: string;
}) {
  if (space.cover_url) return <img src={space.cover_url} alt="" className={cn("size-9 shrink-0 rounded-xl object-cover", className)} />;
  return (
    <span
      aria-hidden
      className={cn("grid size-9 shrink-0 place-items-center rounded-xl text-lg leading-none", className)}
      style={{ backgroundColor: `${space.color}22`, boxShadow: `inset 0 0 0 1px ${space.color}44` }}
    >
      {space.emoji}
    </span>
  );
}

/** Small "which Space is this from" label for cards and notifications. */
export function SpaceChip({ space, className }: { space: Pick<Space, "emoji" | "color" | "name">; className?: string }) {
  return (
    <span
      className={cn("inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[11px] font-medium", className)}
      style={{ backgroundColor: `${space.color}1a`, color: "inherit" }}
    >
      <span aria-hidden>{space.emoji}</span>
      <bdi dir="auto" className="truncate">
        {space.name}
      </bdi>
    </span>
  );
}
