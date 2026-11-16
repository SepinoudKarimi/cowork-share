import { beforeEach, describe, expect, it, vi } from "vitest";

// Minimal browser shims for the demo backend.
function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}
vi.stubGlobal("localStorage", memoryStorage());
vi.stubGlobal("sessionStorage", memoryStorage());
vi.stubGlobal("window", { addEventListener: () => {} });
vi.stubGlobal("BroadcastChannel", undefined);

const { createDemoApi } = await import("./demoApi");
const as = (id: string) => sessionStorage.setItem("sharebite:session-user", id);

describe("demo backend", () => {
  beforeEach(() => {
    localStorage.clear();
    as("u-jordan");
  });

  it("lets only one of two simultaneous joins claim the last share", async () => {
    const api = createDemoApi();
    // Bread: Alex holds 50%, 50% is left. Jordan and Sam both try to grab all of it at once.
    as("u-jordan");
    const a = api.joinRequest("r-bread", 50);
    as("u-sam");
    const b = api.joinRequest("r-bread", 50);
    const results = await Promise.allSettled([a, b]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    as("u-jordan");
    const bread = await api.getRequest("r-bread");
    expect(bread.claimed_units).toBe(100);
    expect(bread.status).toBe("fully_matched");
  });

  it("rejects claiming more than what remains", async () => {
    const api = createDemoApi();
    await expect(api.joinRequest("r-eggs", 4)).rejects.toThrow(/Only 3 eggs/);
  });

  it("runs the full lifecycle and notifies participants", async () => {
    const api = createDemoApi();
    await api.joinRequest("r-bread", 50); // Jordan takes the other half
    as("u-alex");
    await api.startPurchase("r-bread");
    const done = await api.completePurchase("r-bread", 580, "Got a discount");
    expect(done.status).toBe("completed");
    expect(done.purchase?.actual_total_cents).toBe(580);
    as("u-jordan");
    const notes = await api.listNotifications();
    expect(notes.some((n) => n.type === "purchase_confirmed" && n.body.includes("$2.90"))).toBe(true);
  });

  it("only lets the creator cancel and hides other spaces' data", async () => {
    const api = createDemoApi();
    await expect(api.cancelRequest("r-bread")).rejects.toThrow(/Only the creator/);
    await expect(api.getRequest("does-not-exist")).rejects.toThrow(/not found/);
    await expect(api.listRequests("some-other-space")).rejects.toThrow(/Not a member/);
  });

  it("keeps chat private to participants", async () => {
    const api = createDemoApi();
    await expect(api.sendMessage("r-bread", "hi")).rejects.toThrow(/Join the request/);
    expect(await api.listMessages("r-coffee")).not.toHaveLength(0);
  });
});
