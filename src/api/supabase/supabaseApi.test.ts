// @vitest-environment node
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ApiError } from "@/api/types";
import { createSupabaseApi } from "./supabaseApi";

const URL = "http://supabase.test";
const profile = (id: string) => ({ id, full_name: id, avatar_color: "#000", title: "", bio: "", created_at: "2026-01-01T00:00:00Z" });
const row = {
  id: "r-1",
  space_id: "s-1",
  creator_id: "u-a",
  item_name: "Bread",
  description: "",
  category: "food",
  image_url: null,
  total_price_cents: 600,
  share_mode: "percent",
  total_units: 100,
  unit_label: "%",
  deadline: "2030-01-01T00:00:00Z",
  store: null,
  notes: null,
  status: "open",
  purchaser_id: null,
  deadline_reminder_sent: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  currency: "EUR",
  space: { id: "s-1", name: "Berlin Apartment", emoji: "🏠", color: "#f97316" },
  creator: profile("u-a"),
  participants: [
    {
      request_id: "r-1",
      user_id: "u-b",
      units: 25,
      is_creator: false,
      has_paid: false,
      joined_at: "2026-01-01T01:00:00Z",
      profile: profile("u-b"),
    },
    {
      request_id: "r-1",
      user_id: "u-a",
      units: 50,
      is_creator: true,
      has_paid: false,
      joined_at: "2026-01-01T00:00:00Z",
      profile: profile("u-a"),
    },
  ],
  purchase: [],
};

const calls: { url: string; body: unknown }[] = [];
const server = setupServer(
  http.get(`${URL}/auth/v1/user`, () => HttpResponse.json({ message: "invalid JWT" }, { status: 401 })),
  http.post(`${URL}/rest/v1/rpc/:fn`, async ({ request, params }) => {
    const body = await request.json();
    calls.push({ url: String(params.fn), body });
    if (params.fn === "join_request" && (body as { p_units: number }).p_units > 25) {
      return HttpResponse.json({ code: "P0001", message: "onlyAvailable", details: null, hint: null }, { status: 400 });
    }
    if (params.fn === "preview_invite") return HttpResponse.json({ error: "inviteInvalid" });
    if (params.fn === "cancel_request") {
      return HttpResponse.json({ code: "42501", message: "onlyCreatorCancel", details: null, hint: null }, { status: 403 });
    }
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(`${URL}/rest/v1/space_memberships`, () => HttpResponse.json([{ user_id: "u-a" }])),
  http.get(`${URL}/rest/v1/sharing_requests`, ({ request }) => {
    const single = request.headers.get("accept")?.includes("vnd.pgrst.object");
    return HttpResponse.json(single ? row : [row]);
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  calls.length = 0;
  server.resetHandlers();
});
afterAll(() => server.close());

describe("Supabase adapter (mocked with MSW)", () => {
  const api = createSupabaseApi(URL, "anon-key");

  it("reports a signed-out session as null", async () => {
    expect(await api.getSession()).toBeNull();
  });

  it("shapes request rows: creator first, claimed and remaining units, purchase", async () => {
    const [r] = await api.listRequests("s-1");
    expect(r!.participants.map((p) => p.user_id)).toEqual(["u-a", "u-b"]);
    expect(r).toMatchObject({
      claimed_units: 75,
      remaining_units: 25,
      purchase: null,
      currency: "EUR",
      space: { name: "Berlin Apartment" },
    });
    // u-b has left the Space: still shown on the request, flagged as a former member.
    expect(r!.participants.map((p) => p.is_member)).toEqual([true, false]);
  });

  it("joins through the atomic join_request RPC", async () => {
    const r = await api.joinRequest("r-1", 25);
    expect(calls).toEqual([{ url: "join_request", body: { p_request: "r-1", p_units: 25 } }]);
    expect(r.id).toBe("r-1");
  });

  it("maps database errors to typed API errors", async () => {
    const conflict = await api.joinRequest("r-1", 30).catch((e: unknown) => e);
    expect(conflict).toBeInstanceOf(ApiError);
    expect(conflict).toMatchObject({ code: "conflict", key: "onlyAvailable" });

    const forbidden = await api.cancelRequest("r-1").catch((e: unknown) => e);
    expect(forbidden).toMatchObject({ code: "forbidden", key: "onlyCreatorCancel" });
  });

  it("turns invite lookups that return an error into typed errors (the attempt was still recorded)", async () => {
    await expect(api.previewInvite("NOPE-2345-6789")).rejects.toMatchObject({ key: "inviteInvalid", code: "not_found" });
  });

  it("requires a signed-in user for profile writes", async () => {
    await expect(api.updateProfile({ locale: "fa" })).rejects.toMatchObject({ code: "unauthorized" });
  });
});
