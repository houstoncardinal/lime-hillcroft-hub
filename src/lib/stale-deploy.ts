// Every deploy replaces the site's script and image files (their names carry a content hash), and
// Netlify only serves the newest deploy's files. A page loaded before a deploy (an open tab, or a
// page the phone restored from memory) then asks for files that no longer exist: navigation
// breaks and images go missing until the page is reloaded. A private window always loads the new
// version, which is why it looked fine there. When that happens, reload once to get the new version.

const KEY = "tic-new-deploy-reload";
const STALE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading (CSS )?chunk \S+ failed/i;

export function isStaleDeployError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return STALE.test(message);
}

/** Reloads the page, at most once every 30 seconds so a real outage can't cause a reload loop. */
export function reloadForNewDeploy(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const last = Number(window.sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    window.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false; // No storage to guard against loops: show the normal error screen instead.
  }
  window.location.reload();
  return true;
}

let installed = false;
let checking = false;

/**
 * Asks whether this page's own stylesheet still exists. Netlify serves only the newest deploy's
 * files, so a 404 means the page is from an older deploy: reload it to get the current one.
 */
export async function checkForNewDeploy() {
  if (checking || typeof document === "undefined") return;
  const css = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href^="/assets/"]');
  if (!css) return;
  checking = true;
  try {
    const res = await fetch(css.href, { method: "HEAD", cache: "no-store" });
    if (res.status === 404) reloadForNewDeploy();
  } catch {
    // Offline or blocked: keep the page as it is.
  } finally {
    checking = false;
  }
}

/** A page hidden this long (or restored from the phone's memory) checks for a newer deploy. */
const AWAY_MS = 60_000;

export function installStaleDeployRecovery() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  // Vite fires `vite:preloadError` when a script or stylesheet of the page's build is missing.
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadForNewDeploy()) event.preventDefault();
  });
  // Phones keep tabs in memory for days and restore them without asking the server, so a page
  // from an older deploy can come back with missing images and broken links. Check on return.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void checkForNewDeploy();
  });
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) void checkForNewDeploy();
  });
  // A build image that fails to load (its file is gone after a deploy) triggers the same check.
  window.addEventListener(
    "error",
    (event) => {
      const el = event.target;
      if (
        el instanceof HTMLImageElement &&
        new URL(el.currentSrc || el.src, location.href).pathname.startsWith("/assets/")
      ) {
        void checkForNewDeploy();
      }
    },
    true,
  );
}
