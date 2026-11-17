import { parseAmountToCents } from "@/i18n/format";
import { SHARE_MODES } from "@/lib/share-math";
import type { Category, CreateRequestInput, ShareMode } from "@/types";

export const MAX_NAME_LENGTH = 80;
/** Kept for the quantity mode; other modes use SHARE_MODES[mode].maxTotal. */
export const MAX_UNITS = SHARE_MODES.quantity.maxTotal;

/** Raw form state of the "Create request" page (strings as typed by the user). */
export interface CreateFormValues {
  item_name: string;
  description: string;
  category: Category;
  price: string;
  share_mode: ShareMode;
  /** Total in base units (items, grams, millilitres, portions). Ignored in percent mode. */
  total_units: number;
  unit_label: string;
  creator_units: number;
  /** <input type="datetime-local"> value, local time. */
  deadline: string;
  store: string;
  notes: string;
  image_url: string | null;
}

export type CreateField = "item_name" | "price" | "deadline" | "units" | "creator_units";
/** Errors are translation keys (+ params) so they render in the user's language. */
export type CreateFormErrors = Partial<Record<CreateField, { key: string; params?: Record<string, number> }>>;

export function effectiveTotalUnits(f: Pick<CreateFormValues, "share_mode" | "total_units">) {
  return f.share_mode === "percent" ? 100 : f.total_units;
}

export function validateCreateForm(f: CreateFormValues, now = Date.now()): CreateFormErrors {
  const e: CreateFormErrors = {};
  const name = f.item_name.trim();
  if (!name) e.item_name = { key: "validation.nameRequired" };
  else if (name.length > MAX_NAME_LENGTH) e.item_name = { key: "validation.nameTooLong", params: { max: MAX_NAME_LENGTH } };

  const cents = parseAmountToCents(f.price);
  if (!f.price.trim()) e.price = { key: "validation.priceRequired" };
  else if (cents === null) e.price = { key: "validation.priceInvalid" };
  else if (cents <= 0) e.price = { key: "validation.priceRequired" };

  const deadline = new Date(f.deadline).getTime();
  if (!f.deadline || Number.isNaN(deadline) || deadline <= now) e.deadline = { key: "validation.deadlineFuture" };

  const total = effectiveTotalUnits(f);
  const max = SHARE_MODES[f.share_mode].maxTotal;
  if (f.share_mode !== "percent") {
    if (!Number.isInteger(total) || total < 2) e.units = { key: f.share_mode === "equal" ? "validation.peopleMin" : "validation.unitsMin" };
    else if (total > max) e.units = { key: "validation.unitsMax", params: { max } };
  }
  if (!e.units && (!Number.isInteger(f.creator_units) || f.creator_units < 1 || f.creator_units >= total)) {
    e.creator_units = { key: "validation.creatorShare" };
  }
  return e;
}

/** Normalize valid form values into the API payload. */
export function toCreateInput(f: CreateFormValues): CreateRequestInput {
  return {
    item_name: f.item_name.trim(),
    description: f.description.trim(),
    category: f.category,
    image_url: f.image_url,
    total_price_cents: parseAmountToCents(f.price) ?? 0,
    share_mode: f.share_mode,
    total_units: effectiveTotalUnits(f),
    unit_label: f.share_mode === "quantity" ? f.unit_label.trim() : "",
    creator_units: f.creator_units,
    deadline: new Date(f.deadline).toISOString(),
    store: f.store.trim() || null,
    notes: f.notes.trim() || null,
  };
}
