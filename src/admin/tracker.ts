import { recordSiteEvent } from "@/admin/data.functions";
import type { AnalyticsEvent, AnalyticsEventType } from "@/admin/types";

// First-party, cookie-free website statistics for the public pages.
// Events go to the dashboard's shared storage (recordSiteEvent) and, when VITE_ANALYTICS_ENDPOINT
// is set, are also beaconed to that endpoint (docs/admin.md). Nothing is kept in the browser: an
// older version saved up to 5,000 events in localStorage and rewrote that whole list (about 1 MB)
// on every page view and tap, which made phones of returning visitors noticeably slower.

const OLD_LOCAL_KEY = "tic-analytics-v1";
const SESSION_KEY = "tic-session";
const ENDPOINT = import.meta.env["VITE_ANALYTICS_ENDPOINT"] as string | undefined;

/** A random UUID; crypto.randomUUID is missing before iOS 15.4, so build one instead of throwing. */
function randomId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function sessionId() {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = randomId();
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return "anonymous";
  }
}

let oldCopyCleared = false;
/** Frees the space the old in-browser event list used (once per page load). */
function clearOldLocalCopy() {
  if (oldCopyCleared) return;
  oldCopyCleared = true;
  try {
    localStorage.removeItem(OLD_LOCAL_KEY);
  } catch {
    // Storage blocked: nothing to clear.
  }
}

let lastPageview = { path: "", at: 0 };

export function track(type: AnalyticsEventType, path = location.pathname) {
  if (path.startsWith("/admin") || navigator.doNotTrack === "1") return;
  // The root effect can fire twice for one navigation (hydration); count each page view once.
  if (type === "pageview") {
    if (lastPageview.path === path && Date.now() - lastPageview.at < 2000) return;
    lastPageview = { path, at: Date.now() };
  }
  const referrerHost = (() => {
    try {
      const host = document.referrer ? new URL(document.referrer).hostname : "";
      return host === location.hostname ? "" : host.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const event: AnalyticsEvent = {
    id: randomId(),
    type,
    path,
    lang: /^\/es(\/|$)/.test(path) ? "es" : "en",
    referrer: referrerHost,
    device: matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop",
    sessionId: sessionId(),
    at: new Date().toISOString(),
  };
  clearOldLocalCopy();
  void recordSiteEvent({ data: event }).catch(() => undefined);
  if (ENDPOINT) navigator.sendBeacon?.(ENDPOINT, JSON.stringify(event));
}

/** Classify a clicked link into a conversion event, if it is one. */
export function conversionFor(anchor: HTMLAnchorElement): AnalyticsEventType | null {
  const href = anchor.getAttribute("href") ?? "";
  if (href.startsWith("tel:")) return "call";
  if (/google\.com\/maps/.test(href)) return "directions";
  if (anchor.hasAttribute("hreflang")) return "language";
  return null;
}

export function clearTrackedEvents() {
  try {
    localStorage.removeItem(OLD_LOCAL_KEY);
  } catch {
    // ignore
  }
}
