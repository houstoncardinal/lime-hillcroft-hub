import { beforeEach, expect, it, vi } from "vitest";

// In-memory stand-in for Netlify Blobs with the same compare-and-swap rules.
const mem = vi.hoisted(() => {
  const state = { map: new Map<string, { data: unknown; etag: string }>(), fail: false, n: 0 };
  const store = {
    async get(key: string) {
      if (state.fail) throw new Error("Blobs unavailable");
      return state.map.get(key) ?? null;
    },
    async set(key: string, value: unknown, c: { onlyIfNew: true } | { onlyIfMatch: string }) {
      if (state.fail) throw new Error("Blobs unavailable");
      const cur = state.map.get(key);
      if ("onlyIfNew" in c ? cur : cur?.etag !== c.onlyIfMatch) return false;
      state.map.set(key, { data: structuredClone(value), etag: `e${++state.n}` });
      return true;
    },
  };
  return Object.assign(state, { store });
});
vi.mock("@/admin/blob-store.server", () => ({ adminStore: () => mem.store }));
vi.mock("@/admin/session.server", () => ({ requireAdmin: async () => "owner@example.invalid" }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (input: unknown): unknown => input;
    const builder = {
      validator: (fn: typeof validate) => { validate = fn; return builder; },
      handler: (fn: (input: { data: unknown }) => unknown) => (input: { data: unknown }) => fn({ data: validate(input.data) }),
    };
    return builder;
  },
}));
import { DAILY_EVENT_CAP, readAdminData, readSiteEvents, recordSiteEvent, writeAdminData } from "@/admin/data.functions";

const event = (id = crypto.randomUUID()) => ({ id, type: "pageview" as const, path: "/shop?x=1", lang: "en" as const, referrer: "", device: "desktop" as const, sessionId: "test", at: "2026-10-22T22:00:00.000Z" });
const state = (note: string) => ({ version: 1 as const, products: [], movements: [], employees: [], timeEntries: [], payrollRuns: [], cameras: [], events: [], settings: { demo: false, overtimeThreshold: 40, overtimeMultiplier: 1.5, payPeriod: "weekly" as const, note } });
beforeEach(() => { mem.map.clear(); mem.fail = false; });

it("stores a visit once, without its query string, and the dashboard reads it back", async () => {
  const e = event();
  expect(await recordSiteEvent({ data: e })).toEqual({ ok: true });
  expect(await recordSiteEvent({ data: e })).toEqual({ ok: true }); // retried beacon: no duplicate
  const events = await readSiteEvents({ data: undefined });
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ id: e.id, path: "/shop" });
});
it("stops storing visits once the day's fixed cap is reached", async () => {
  const today = `events/${new Date().toISOString().slice(0, 10)}`;
  mem.map.set(today, { data: { events: Array.from({ length: DAILY_EVENT_CAP }, () => ({ ...event(), at: new Date().toISOString() })) }, etag: "full" });
  expect(await recordSiteEvent({ data: event() })).toEqual({ ok: false });
  expect((mem.map.get(today)!.data as { events: unknown[] }).events).toHaveLength(DAILY_EVENT_CAP);
});
it("fails closed when storage is unavailable", async () => {
  mem.fail = true;
  expect(await recordSiteEvent({ data: event() })).toEqual({ ok: false });
});
it("keeps every visit when several arrive at once", async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => recordSiteEvent({ data: event() })));
  expect(results.every((r) => r.ok)).toBe(true);
  expect(await readSiteEvents({ data: undefined })).toHaveLength(5);
});
it("saves the dashboard with revision checks so stale devices can't overwrite newer data", async () => {
  expect(await readAdminData({ data: undefined })).toBeNull();
  expect(await writeAdminData({ data: { revision: 0, data: state("first") } })).toEqual({ conflict: false, revision: 1 });
  expect(await writeAdminData({ data: { revision: 0, data: state("other device") } })).toEqual({ conflict: true, revision: 0 });
  expect(await writeAdminData({ data: { revision: 1, data: state("second") } })).toEqual({ conflict: false, revision: 2 });
  expect(await writeAdminData({ data: { revision: 1, data: state("stale") } })).toEqual({ conflict: true, revision: 1 });
  const saved = await readAdminData({ data: undefined });
  expect(saved?.revision).toBe(2);
  expect((saved?.data.settings as { note?: string }).note).toBe("second");
});
