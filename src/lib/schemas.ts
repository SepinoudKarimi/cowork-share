/**
 * Zod schemas shared by the UI forms and the backend (demo server validates every write with them).
 * Messages are i18n keys so validation errors render in the user's language.
 */
import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import { SHARE_MODES } from "@/lib/share-math";
import { SPACE_DESCRIPTION_MAX, SPACE_NAME_MAX, SPACE_TYPE_KEYS } from "@/lib/spaces";

const CATEGORY_KEYS = ["food", "beverages", "groceries", "office", "household", "snacks", "other"] as const;
const SHARE_MODE_KEYS = ["percent", "quantity", "weight", "volume", "equal"] as const;
/** Cover images are stored as small data URLs in the demo, or https URLs (e.g. Supabase Storage). */
const imageUrl = z
  .string()
  .max(1_500_000, "validation.imageTooLarge")
  .refine((v) => v.startsWith("data:image/") || v.startsWith("https://"), "validation.imageInvalid");

export const createSpaceSchema = z.object({
  name: z.string().trim().min(2, "validation.spaceNameMin").max(SPACE_NAME_MAX, "validation.spaceNameMax"),
  description: z.string().trim().max(SPACE_DESCRIPTION_MAX, "validation.descriptionMax"),
  type: z.enum(SPACE_TYPE_KEYS as [string, ...string[]]),
  emoji: z.string().trim().min(1).max(16),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  cover_url: imageUrl.nullable(),
  language: z.enum(SUPPORTED_LANGUAGES as unknown as [string, ...string[]]),
  currency: z.string().regex(/^[A-Z]{3}$/, "validation.currencyInvalid"),
  location: z.string().trim().max(80, "validation.locationMax").nullable(),
  visibility: z.enum(["private", "discoverable"]),
  join_policy: z.enum(["open", "approval"]),
});

export const updateSpaceSchema = createSpaceSchema.partial();

export const createInviteSchema = z.object({
  expiresInDays: z.number().int().min(1).max(365).nullable(),
  maxUses: z.number().int().min(1).max(1000).nullable(),
});

export const createRequestSchema = z
  .object({
    item_name: z.string().trim().min(1, "validation.nameRequired").max(80, "validation.nameTooLong"),
    description: z.string().trim().max(300),
    category: z.enum(CATEGORY_KEYS),
    image_url: imageUrl.nullable(),
    total_price_cents: z.number().int("validation.priceInvalid").positive("validation.priceRequired").max(10_000_000),
    share_mode: z.enum(SHARE_MODE_KEYS),
    total_units: z.number().int("validation.unitsMin").min(2, "validation.unitsMin"),
    unit_label: z.string().trim().max(20),
    creator_units: z.number().int("validation.creatorShare").min(1, "validation.creatorShare"),
    deadline: z.iso.datetime({ offset: true, message: "validation.deadlineFuture" }),
    store: z.string().trim().max(80).nullable(),
    notes: z.string().trim().max(200).nullable(),
  })
  .superRefine((v, ctx) => {
    const total = v.share_mode === "percent" ? 100 : v.total_units;
    if (total > SHARE_MODES[v.share_mode].maxTotal) ctx.addIssue({ code: "custom", path: ["total_units"], message: "validation.unitsMax" });
    if (v.creator_units >= total) ctx.addIssue({ code: "custom", path: ["creator_units"], message: "validation.creatorShare" });
  });

export const notificationPrefsSchema = z.object({
  new_requests: z.boolean(),
  joins: z.boolean(),
  matched: z.boolean(),
  purchases: z.boolean(),
  messages: z.boolean(),
  deadlines: z.boolean(),
  membership: z.boolean(),
  followed_categories: z.array(z.enum(CATEGORY_KEYS)).max(CATEGORY_KEYS.length),
  important_only: z.boolean(),
  frequency: z.enum(["instant", "digest"]),
  digest_hour: z.number().int().min(0).max(23),
  quiet_hours: z.object({
    enabled: z.boolean(),
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  }),
  browser_push: z.boolean(),
});

/** First issue's message (an i18n key) per top-level field — for showing inline form errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    out[key] ??= issue.message;
  }
  return out;
}
