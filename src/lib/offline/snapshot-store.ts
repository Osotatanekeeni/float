import type { Snapshot } from "@/lib/snapshot/types";

// The last synced snapshot, kept in IndexedDB for offline reading (FLT-PWA-03). Never in the service
// worker cache, and cleared on sign-out, so it can't outlive the session.
const DB = "float";
const STORE = "snapshot";
const KEY = "latest";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = action(db.transaction(STORE, mode).objectStore(STORE));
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
