// Server-only key/value storage for the /admin dashboard and website statistics.
//
// On Netlify this is Netlify Blobs: built into every Netlify site, no account, keys or setup.
// Writes are compare-and-swap (onlyIfNew / onlyIfMatch), so concurrent saves can never silently
// overwrite each other. In `npm run dev` (no Netlify runtime) the same API is backed by JSON files
// in .data/ (gitignored). Production builds never fall back to files: a function's disk is
// temporary, so data written there would be lost.

export type Entry<T> = { data: T; etag: string };
export type WriteCondition = { onlyIfNew: true } | { onlyIfMatch: string };

export interface KeyValueStore {
  get<T>(key: string): Promise<Entry<T> | null>;
  /** Writes only if the condition holds; returns false when it doesn't (someone else wrote first). */
  set(key: string, value: unknown, condition: WriteCondition): Promise<boolean>;
}

const STORE_NAME = "tic-admin";

function netlifyStore(): KeyValueStore {
  const ready = import("@netlify/blobs").then(({ getStore }) =>
    getStore({ name: STORE_NAME, consistency: "strong" }),
  );
  return {
    async get<T>(key: string) {
      const store = await ready;
      const entry = await store.getWithMetadata(key, { type: "json" });
      if (!entry) return null;
      return { data: entry.data as T, etag: entry.etag ?? "" };
    },
    async set(key, value, condition) {
      const store = await ready;
      const result = await store.setJSON(key, value, condition);
      return result.modified;
    },
  };
}

function fileStore(): KeyValueStore {
  let queue: Promise<unknown> = Promise.resolve();
  // One write at a time in this process, so the etag check and the write can't interleave.
  const serial = <R>(fn: () => Promise<R>): Promise<R> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };
  const paths = async (key: string) => {
    const { join } = await import("node:path");
    const dir = join(process.cwd(), ".data", STORE_NAME);
    return { dir, file: join(dir, `${encodeURIComponent(key)}.json`) };
  };
  const read = async <T>(key: string): Promise<Entry<T> | null> => {
    const { readFile } = await import("node:fs/promises");
    try {
      return JSON.parse(await readFile((await paths(key)).file, "utf8")) as Entry<T>;
    } catch {
      return null;
    }
  };
  return {
    get: read,
    set: (key, value, condition) =>
      serial(async () => {
        const current = await read(key);
        if ("onlyIfNew" in condition ? current : current?.etag !== condition.onlyIfMatch)
          return false;
        const { mkdir, writeFile } = await import("node:fs/promises");
        const { dir, file } = await paths(key);
        await mkdir(dir, { recursive: true });
        await writeFile(file, JSON.stringify({ data: value, etag: crypto.randomUUID() }));
        return true;
      }),
  };
}

let store: KeyValueStore | undefined;

export function adminStore(): KeyValueStore {
  store ??= import.meta.env.DEV ? fileStore() : netlifyStore();
  return store;
}
