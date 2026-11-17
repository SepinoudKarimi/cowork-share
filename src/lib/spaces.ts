import { Briefcase, Building2, GraduationCap, Heart, Home, type LucideIcon, Mountain, Trees, Users } from "lucide-react";
import type { SpaceType } from "@/types";

export const SPACE_TYPES: Record<SpaceType, { emoji: string; color: string; icon: LucideIcon }> = {
  household: { emoji: "🏠", color: "#f97316", icon: Home },
  coworking: { emoji: "🏢", color: "#10b981", icon: Building2 },
  university: { emoji: "🎓", color: "#6366f1", icon: GraduationCap },
  family: { emoji: "👨‍👩‍👧", color: "#ec4899", icon: Heart },
  neighborhood: { emoji: "🏘️", color: "#14b8a6", icon: Trees },
  friends: { emoji: "👥", color: "#8b5cf6", icon: Users },
  office: { emoji: "💼", color: "#0ea5e9", icon: Briefcase },
  community: { emoji: "🌍", color: "#22c55e", icon: Mountain },
  other: { emoji: "✨", color: "#64748b", icon: Users },
};

export const SPACE_TYPE_KEYS = Object.keys(SPACE_TYPES) as SpaceType[];

export const SPACE_COLORS = ["#10b981", "#0ea5e9", "#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#eab308", "#14b8a6", "#64748b"];

/** Currencies offered when creating a Space (any ISO 4217 code works in the backend). */
export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "IRR", "TRY", "CAD", "AUD", "SEK", "JPY"] as const;

export const SPACE_NAME_MAX = 60;
export const SPACE_DESCRIPTION_MAX = 280;

const LAST_SPACE_KEY = "sharebite:last-space";

export function rememberSpace(spaceId: string) {
  try {
    localStorage.setItem(LAST_SPACE_KEY, spaceId);
  } catch {
    /* storage unavailable */
  }
}

export function lastSpaceId(): string | null {
  try {
    return localStorage.getItem(LAST_SPACE_KEY);
  } catch {
    return null;
  }
}
