import type { Snapshot } from "@/lib/snapshot/types";

// The last synced snapshot, kept in IndexedDB for offline reading (FLT-PWA-03). Never in the service
// worker cache, and cleared on sign-out, so it can't outlive the session.
const DB = "float";
const STORE = "snapshot";
const QUEUE = "queue";
const KEY = "latest";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      if (!req.result.objectStoreNames.contains(QUEUE)) req.result.createObjectStore(QUEUE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>, storeName = STORE): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = action(db.transaction(storeName, mode).objectStore(storeName));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export const saveSnapshot = (snapshot: Snapshot) => run("readwrite", (s) => s.put(snapshot, KEY)).then(() => undefined);
export const readSnapshot = () => run<Snapshot | undefined>("readonly", (s) => s.get(KEY));
export const clearSnapshot = () => run("readwrite", (s) => s.delete(KEY)).then(() => undefined);

/** A quick add made offline (FLT-PWA-04). Never shown as saved until the server confirms it. */
export interface QueuedWrite {
  /** Also the idempotency key, so a replay can't create it twice. */
  id: string;
  url: string;
  body: unknown;
  label: string;
  queuedAt: string;
  error?: string;
}

export const QUEUE_EVENT = "float-queue-changed";
const changed = () => window.dispatchEvent(new Event(QUEUE_EVENT));

export const enqueue = (write: QueuedWrite) => run("readwrite", (s) => s.put(write), QUEUE).then(changed);
export const listQueue = () => run<QueuedWrite[]>("readonly", (s) => s.getAll(), QUEUE);
const removeQueued = (id: string) => run("readwrite", (s) => s.delete(id), QUEUE);
const updateQueued = (write: QueuedWrite) => run("readwrite", (s) => s.put(write), QUEUE);

/**
 * Replays queued writes in order with their idempotency keys. Stops at the first network failure (still
 * offline); a refusal from the server is kept with its message so it can be fixed, never retried blindly.
 * Returns how many were saved.
 */
export async function flushQueue(): Promise<number> {
  let saved = 0;
  const items = (await listQueue()).filter((w) => !w.error).sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  for (const write of items) {
    let res: Response;
    try {
      res = await fetch(write.url, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": write.id }, body: JSON.stringify(write.body) });
    } catch {
      break;
    }
    if (res.ok) {
      await removeQueued(write.id);
      saved += 1;
    } else if (res.status !== 401) {
      const data = (await res.json().catch(() => null)) as { message?: string; fields?: Record<string, string> } | null;
      await updateQueued({ ...write, error: Object.values(data?.fields ?? {})[0] ?? data?.message ?? "The server refused it" });
    } else {
      break;
    }
  }
  changed();
  return saved;
}

export async function discardQueued(id: string) {
  await removeQueued(id);
  changed();
}

/** Signing out drops the queue too: queued writes belong to the person who made them. */
export async function clearQueue() {
  await run("readwrite", (s) => s.clear(), QUEUE);
}
