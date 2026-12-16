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

/** Vite fires `vite:preloadError` when a script or stylesheet of the page's build is missing. */
export function installStaleDeployRecovery() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadForNewDeploy()) event.preventDefault();
  });
}
