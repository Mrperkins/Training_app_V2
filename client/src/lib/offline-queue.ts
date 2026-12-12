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

export interface QueuedSetBody {
  workoutLogId: number;
  programExerciseId: number;
  exerciseId: number;
  setNumber: number;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  completed: boolean;
}

export interface PendingSetLog {
  localId?: number;
  url: string;
  body: QueuedSetBody;
  enqueuedAt: number;
  /**
   * The account that logged the set. The queue lives in the browser, not the
   * account, so another athlete signing in on this device must neither send
   * nor delete it. Only the owner drains it.
   */
  ownerId?: string;
}

export async function enqueueSetLog(body: QueuedSetBody, ownerId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).add({ url: "/api/set-logs", body, enqueuedAt: Date.now(), ownerId });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function allItems(db: IDBDatabase): Promise<PendingSetLog[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Sets waiting for this account (other accounts' queued sets aren't counted). */
export async function getPendingCount(ownerId: string): Promise<number> {
  const db = await openDB();
  return (await allItems(db)).filter(i => i.ownerId === ownerId).length;
}

export interface DrainResult {
  /** Sets now stored on the server (sent, or already there from a reply that never arrived). */
  sent: number;
  /** Sets the server refused for good: the workout was already finished or discarded (409), the exercise is locked, or the set is invalid. */
  refused: number;
  /** Sets still queued (offline again, or a server error); they're kept for the next attempt. */
  remaining: number;
}

// Retrying these can never succeed, so the set leaves the queue (and is
// counted as refused). Only the owner's sets are ever sent, so a 403 is not
// another account's session refusing them.
const PERMANENT_REFUSALS = new Set([400, 403, 404, 409, 422]);

const inFlight = new Map<string, Promise<DrainResult>>();

type LockManagerLike = { request<T>(name: string, cb: () => Promise<T>): Promise<T> };

/**
 * Runs `fn` while holding this account's queue lock in every tab of the
 * browser. The queue (IndexedDB) is shared by all tabs, and when the network
 * comes back every open tab gets the "online" event at once: without a
 * cross-tab lock two tabs read the same queued set, both find it not yet
 * stored, and both post it (two rows for one set). With the lock, the second
 * tab reads the queue after the first has emptied it. Browsers without the
 * Web Locks API fall back to the per-tab guard below.
 */
function withQueueLock<T>(ownerId: string, fn: () => Promise<T>): Promise<T> {
  const locks = (typeof navigator !== "undefined" ? (navigator as unknown as { locks?: LockManagerLike }).locks : undefined);
  if (!locks || typeof locks.request !== "function") return fn();
  return locks.request(`aithos-offline-set-queue:${ownerId}`, fn);
}

/**
 * Replays this account's queued sets in order. Only one drain per account
 * runs at a time: a second caller in this tab (the "online" event, page load,
 * Finish) waits for the same run, and other tabs wait for the cross-tab lock,
 * so overlapping drains never post a set twice.
 */
export function drainQueue(ownerId: string, onProgress?: (remaining: number) => void): Promise<DrainResult> {
  let run = inFlight.get(ownerId);
  if (!run) {
    run = withQueueLock(ownerId, () => drainOnce(ownerId, onProgress)).finally(() => { inFlight.delete(ownerId); });
    inFlight.set(ownerId, run);
  }
  return run;
}

async function deleteItem(db: IDBDatabase, localId: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(localId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

type StoredSet = { programExerciseId: number | null; setNumber: number | null; weight: number | null; reps: number | null; rpe: number | null; completed: boolean | null };

/**
 * A request can reach the server and store the set even though its reply
 * never arrives (fetch rejects the same way as when it never left). So before
 * replaying, look for the identical set already stored in that workout.
 */
function alreadyStored(stored: StoredSet[], b: QueuedSetBody): boolean {
  return stored.some(s =>
    s.programExerciseId === b.programExerciseId && s.setNumber === b.setNumber
    && (s.weight ?? null) === (b.weight ?? null) && (s.reps ?? null) === (b.reps ?? null)
    && (s.rpe ?? null) === (b.rpe ?? null) && !!s.completed === !!b.completed);
}

async function drainOnce(ownerId: string, onProgress?: (remaining: number) => void): Promise<DrainResult> {
  const db = await openDB();
  const mine = (await allItems(db)).filter(i => i.ownerId === ownerId);

  let sent = 0;
  let refused = 0;
  const storedByLog = new Map<number, StoredSet[]>();
  for (const item of mine) {
    try {
      const logId = item.body.workoutLogId;
      if (!storedByLog.has(logId)) {
        const r = await fetch(`/api/workout-logs/${logId}/sets`, { credentials: "include" });
        // Unreadable (closed elsewhere, not hers, server error): just try the POST.
        storedByLog.set(logId, r.ok ? await r.json() as StoredSet[] : []);
      }
      if (alreadyStored(storedByLog.get(logId)!, item.body)) {
        await deleteItem(db, item.localId!);
        sent++;
        onProgress?.(await getPendingCount(ownerId));
        continue;
      }
    } catch {
      break; // offline again: keep this and the rest, in order
    }
    let r: Response;
    try {
      r = await fetch(item.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(item.body),
      });
    } catch {
      break;
    }
    if (r.ok || PERMANENT_REFUSALS.has(r.status)) {
      await deleteItem(db, item.localId!);
      if (r.ok) {
        sent++;
        // The server keeps one row per set number: this version replaces any
        // earlier one it held, so a later identical replay (8 → 10 → 8 after
        // two Redos) is compared with what is stored now, not a superseded copy.
        const stored = storedByLog.get(item.body.workoutLogId);
        if (stored) {
          const kept = stored.filter(s => !(s.programExerciseId === item.body.programExerciseId && s.setNumber === item.body.setNumber));
          kept.push({ ...item.body });
          storedByLog.set(item.body.workoutLogId, kept);
        }
      } else refused++;
      onProgress?.(await getPendingCount(ownerId));
    } else {
      break; // signed out, rate-limited or a server error: keep it (and the order) for the next attempt
    }
  }
  return { sent, refused, remaining: await getPendingCount(ownerId) };
}
