/**
 * Lightweight offline queue using native IndexedDB.
 * Stores pending set-log POST payloads when the device is offline,
 * then replays them in order when connectivity is restored.
 */

const DB_NAME = "volt-offline";
const STORE = "setLogs";
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "localId", autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface PendingSetLog {
  localId?: number;
  url: string;
  body: object;
  enqueuedAt: number;
}

export async function enqueueSetLog(body: object): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).add({ url: "/api/set-logs", body, enqueuedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingCount(): Promise<number> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function drainQueue(onProgress?: (remaining: number) => void): Promise<void> {
  const db = await openDB();
  const all: PendingSetLog[] = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  for (const item of all) {
    try {
      const r = await fetch(item.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(item.body),
      });
      if (r.ok || r.status === 409) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, "readwrite");
          tx.objectStore(STORE).delete(item.localId!);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        const remaining = await getPendingCount();
        onProgress?.(remaining);
      }
    } catch {
      break;
    }
  }
}
