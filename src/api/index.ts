import { createDemoApi } from "@/api/mock/demoApi";
import { createSupabaseApi } from "@/api/supabase/supabaseApi";
import type { DataApi } from "@/api/types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Supabase when configured, otherwise the in-browser demo backend. */
export const api: DataApi = url && key ? createSupabaseApi(url, key) : createDemoApi();

export { ApiError } from "@/api/types";
export type { DataApi, RealtimeEvent, Session } from "@/api/types";
