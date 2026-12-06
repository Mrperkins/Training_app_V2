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

export interface DrainResult {
  /** Sets the server stored. */
  sent: number;
  /** Sets the server refused for good: the workout was already finished or discarded (409), the exercise is locked, or the set is invalid or not hers. */
  refused: number;
  /** Sets still queued (offline again, or a server error); they're kept for the next attempt. */
  remaining: number;
}

// Retrying these can never succeed, so the set leaves the queue (and is counted as refused).
const PERMANENT_REFUSALS = new Set([400, 403, 404, 409, 422]);

let inFlight: Promise<DrainResult> | null = null;

/**
 * Replays queued sets in order. Only one drain runs at a time: a second
 * caller (the "online" event, page load, Finish) waits for the same run, so
 * a set is never posted twice by overlapping drains.
 */
export function drainQueue(onProgress?: (remaining: number) => void): Promise<DrainResult> {
  if (!inFlight) {
    inFlight = drainOnce(onProgress).finally(() => { inFlight = null; });
  }
  return inFlight;
}

async function deleteItem(db: IDBDatabase, localId: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(localId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function drainOnce(onProgress?: (remaining: number) => void): Promise<DrainResult> {
  const db = await openDB();
  const all: PendingSetLog[] = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  let sent = 0;
  let refused = 0;
  for (const item of all) {
    let r: Response;
    try {
      r = await fetch(item.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(item.body),
      });
    } catch {
      break; // offline again: keep this and the rest, in order
    }
    if (r.ok || PERMANENT_REFUSALS.has(r.status)) {
      await deleteItem(db, item.localId!);
      if (r.ok) sent++; else refused++;
      onProgress?.(await getPendingCount());
    } else {
      break; // signed out, rate-limited or a server error: keep it (and the order) for the next attempt
    }
  }
  return { sent, refused, remaining: await getPendingCount() };
}
