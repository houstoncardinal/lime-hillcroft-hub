import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { AdminData, AnalyticsEvent } from "@/admin/types";

const stateSchema = z.object({
  version: z.literal(1),
  products: z.array(z.object({ id: z.string(), quantity: z.number().int().nonnegative(), price: z.number().int().nonnegative(), cost: z.number().int().nonnegative() }).passthrough()),
  movements: z.array(z.object({ id: z.string(), productId: z.string(), delta: z.number().int() }).passthrough()),
  employees: z.array(z.object({ id: z.string(), active: z.boolean(), pinHash: z.string(), hourlyRate: z.number().int().nonnegative() }).passthrough()),
  timeEntries: z.array(z.object({ id: z.string(), employeeId: z.string(), clockIn: z.string().datetime(), clockOut: z.string().datetime().nullable(), breakMinutes: z.number().int().nonnegative() }).passthrough()),
  payrollRuns: z.array(z.object({ id: z.string(), status: z.enum(["draft", "approved", "paid"]) }).passthrough()),
  cameras: z.array(z.object({ id: z.string() }).passthrough()),
  events: z.array(z.unknown()),
  settings: z.object({ demo: z.boolean(), overtimeThreshold: z.number().positive(), overtimeMultiplier: z.number().min(1), payPeriod: z.enum(["weekly", "biweekly"]) }).passthrough(),
}).superRefine((s, ctx) => {
  const pins = s.employees.filter((e) => e.active && e.pinHash).map((e) => e.pinHash);
  if (new Set(pins).size !== pins.length) ctx.addIssue({ code: "custom", message: "Active staff must have different PINs" });
  const open = s.timeEntries.filter((e) => !e.clockOut).map((e) => e.employeeId);
  if (new Set(open).size !== open.length) ctx.addIssue({ code: "custom", message: "An employee already has an open shift" });
  if (s.timeEntries.some((e) => e.clockOut && Date.parse(e.clockOut) <= Date.parse(e.clockIn))) ctx.addIssue({ code: "custom", message: "Clock-out must follow clock-in" });
});

// Storage: Netlify Blobs (src/admin/blob-store.server.ts). The dashboard is one document with a
// revision number; a save must name the revision it edited, so two devices never overwrite each
// other. Website statistics are kept as one document per day (UTC).
const STATE_KEY = "store-state/main";
let storeModule: Promise<typeof import("@/admin/blob-store.server")> | undefined;
/** Server-only storage, loaded once (dynamic import keeps it out of the browser bundle). */
const loadStore = async () => (await (storeModule ??= import("@/admin/blob-store.server"))).adminStore();
type StoredState = { revision: number; data: AdminData; updatedAt: string };

export const readAdminData = createServerFn({ method: "GET" }).handler(async () => {
  const { requireAdmin } = await import("@/admin/session.server");
  await requireAdmin();
  const store = await loadStore();
  try {
    const entry = await store.get<StoredState>(STATE_KEY);
    return entry ? { data: entry.data.data, revision: entry.data.revision } : null;
  } catch (e) {
    console.error("Dashboard load failed:", e);
    throw new Error("Couldn't load shared store data");
  }
});

export const writeAdminData = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ revision: z.number().int().nonnegative(), data: stateSchema }).parse(input))
  .handler(async ({ data: input }) => {
    const { requireAdmin } = await import("@/admin/session.server");
    await requireAdmin();
    const store = await loadStore();
    const payload = JSON.parse(JSON.stringify(input.data)) as AdminData;
    const next = (revision: number): StoredState => ({ revision, data: payload, updatedAt: new Date().toISOString() });
    try {
      if (input.revision === 0) {
        const created = await store.set(STATE_KEY, next(1), { onlyIfNew: true });
        return created ? { conflict: false, revision: 1 } : { conflict: true, revision: 0 };
      }
      const current = await store.get<StoredState>(STATE_KEY);
      if (!current || current.data.revision !== input.revision) return { conflict: true, revision: input.revision };
      const saved = await store.set(STATE_KEY, next(input.revision + 1), { onlyIfMatch: current.etag });
      return saved ? { conflict: false, revision: input.revision + 1 } : { conflict: true, revision: input.revision };
    } catch (e) {
      console.error("Dashboard save failed:", e);
      throw new Error("Couldn't save shared store data");
    }
  });

/** Fixed-size cap on stored visitor events per day, so automated traffic can't grow storage without bound. */
export const DAILY_EVENT_CAP = 5000;
const RETENTION_DAYS = 90;
const dayKey = (iso: string) => `events/${iso.slice(0, 10)}`;
type DayEvents = { events: AnalyticsEvent[] };

const eventSchema = z.object({ id: z.string().uuid(), type: z.enum(["pageview", "call", "directions", "language"]), path: z.string().max(200).startsWith("/"), lang: z.enum(["en", "es"]), referrer: z.string().max(200), device: z.enum(["mobile", "desktop"]), sessionId: z.string().max(64), at: z.string().datetime() });
export const recordSiteEvent = createServerFn({ method: "POST" }).validator((input: unknown) => eventSchema.parse(input)).handler(async ({ data }) => {
  const store = await loadStore();
  const at = new Date().toISOString();
  const event = { ...data, at, path: data.path.split(/[?#]/)[0] ?? "/" } as AnalyticsEvent;
  const key = dayKey(at);
  // Append with compare-and-swap; the day's cap is checked in the same write, so it holds under
  // concurrency. Fails closed (stores nothing) when the cap is reached or storage is unavailable.
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const entry = await store.get<DayEvents>(key);
      const events = entry?.data.events ?? [];
      if (events.some((e) => e.id === event.id)) return { ok: true };
      if (events.length >= DAILY_EVENT_CAP) return { ok: false };
      const saved = await store.set(key, { events: [...events, event] }, entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true });
      if (saved) return { ok: true };
      await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * (attempt + 1)));
    }
  } catch (e) {
    console.error("Visit not recorded:", e);
  }
  return { ok: false };
});

export const readSiteEvents = createServerFn({ method: "GET" }).handler(async () => {
  const { requireAdmin } = await import("@/admin/session.server");
  await requireAdmin();
  const store = await loadStore();
  const since = new Date(Date.now() - RETENTION_DAYS * 86400000).toISOString();
  const keys = Array.from({ length: RETENTION_DAYS + 1 }, (_, i) => dayKey(new Date(Date.now() - i * 86400000).toISOString()));
  const events: AnalyticsEvent[] = [];
  try {
    for (let i = 0; i < keys.length; i += 15) {
      const days = await Promise.all(keys.slice(i, i + 15).map((k) => store.get<DayEvents>(k)));
      for (const day of days) if (day) events.push(...day.data.events);
    }
  } catch (e) {
    console.error("Website visits load failed:", e);
    throw new Error("Couldn't load website visits");
  }
  return events
    .filter((e) => e.at >= since)
    .sort((a, b) => (a.at === b.at ? a.id.localeCompare(b.id) : a.at < b.at ? 1 : -1));
});
