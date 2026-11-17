import { Apple, Coffee, Cookie, Croissant, type LucideIcon, Package, Paperclip, SprayCan } from "lucide-react";
import type { Category, RequestStatus } from "@/types";

export const CATEGORIES: Record<Category, { label: string; icon: LucideIcon; tile: string; text: string }> = {
  food: {
    label: "Food",
    icon: Croissant,
    tile: "from-amber-100 to-orange-200 dark:from-amber-950 dark:to-orange-900",
    text: "text-orange-600 dark:text-orange-300",
  },
  beverages: {
    label: "Beverages",
    icon: Coffee,
    tile: "from-yellow-100 to-amber-200 dark:from-yellow-950 dark:to-amber-900",
    text: "text-amber-700 dark:text-amber-300",
  },
  groceries: {
    label: "Groceries",
    icon: Apple,
    tile: "from-lime-100 to-emerald-200 dark:from-lime-950 dark:to-emerald-900",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  snacks: {
    label: "Snacks",
    icon: Cookie,
    tile: "from-rose-100 to-pink-200 dark:from-rose-950 dark:to-pink-900",
    text: "text-rose-600 dark:text-rose-300",
  },
  office: {
    label: "Office supplies",
    icon: Paperclip,
    tile: "from-sky-100 to-indigo-200 dark:from-sky-950 dark:to-indigo-900",
    text: "text-indigo-600 dark:text-indigo-300",
  },
  household: {
    label: "Household",
    icon: SprayCan,
    tile: "from-teal-100 to-cyan-200 dark:from-teal-950 dark:to-cyan-900",
    text: "text-cyan-700 dark:text-cyan-300",
  },
  other: {
    label: "Other",
    icon: Package,
    tile: "from-slate-100 to-slate-200 dark:from-slate-900 dark:to-slate-800",
    text: "text-slate-600 dark:text-slate-300",
  },
};

export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];

export const STATUSES: Record<RequestStatus, { label: string; className: string; dot: string; hint: string }> = {
  open: {
    label: "Open",
    className: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300",
    dot: "bg-emerald-500",
    hint: "Members can join",
  },
  fully_matched: {
    label: "Fully matched",
    className: "bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-950 dark:text-violet-300",
    dot: "bg-violet-500",
    hint: "100% claimed — time to buy",
  },
  purchasing: {
    label: "Purchasing",
    className: "bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-950 dark:text-sky-300",
    dot: "bg-sky-500",
    hint: "Someone is buying it",
  },
  completed: {
    label: "Completed",
    className: "bg-slate-100 text-slate-700 ring-slate-600/20 dark:bg-slate-800 dark:text-slate-300",
    dot: "bg-slate-500",
    hint: "Bought and shared",
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950 dark:text-red-300",
    dot: "bg-red-500",
    hint: "No longer active",
  },
  expired: {
    label: "Expired",
    className: "bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-950 dark:text-amber-300",
    dot: "bg-amber-500",
    hint: "Deadline passed before it was matched",
  },
};
