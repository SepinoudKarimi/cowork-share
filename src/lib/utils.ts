import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Locale-aware formatters live in the i18n layer; re-exported here for convenience.
export { formatDeadline, formatMoney, timeAgo, timeLeft } from "@/i18n/format";

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function firstName(name: string) {
  return name.split(" ")[0] ?? name;
}

export function isUrgent(iso: string, now = Date.now()) {
  const ms = new Date(iso).getTime() - now;
  return ms > 0 && ms < 2 * 3600 * 1000;
}

export function uid() {
  return crypto.randomUUID();
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
