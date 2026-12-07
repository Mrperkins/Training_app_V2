/**
 * Rest between sets as a deadline, not a tick counter.
 *
 * The logger used to subtract one second per `setInterval` tick. Phones
 * suspend timers when the screen locks and browsers throttle background tabs,
 * so the count fell behind the wall clock (and the workout clock re-rendering
 * the page every second reset the interval, so it never moved at all). A
 * deadline is right whenever it is read: on every tick, on return from the
 * background, and after a reload.
 */

export type RestState = {
  /** Wall-clock ms when the rest ends. */
  endsAt: number;
  /** The rest's full length in seconds (shown as "Rest: m:ss"), after any ±15 s. */
  totalSec: number;
};

export function startRest(now: number, durationSec: number): RestState {
  const totalSec = Math.max(0, Math.round(durationSec));
  return { endsAt: now + totalSec * 1000, totalSec };
}

/** Whole seconds left, never negative, never more than the rest's length (a clock set back can't lengthen it). */
export function remainingSec(rest: RestState, now: number): number {
  const left = Math.ceil((rest.endsAt - now) / 1000);
  return Math.min(rest.totalSec, Math.max(0, left));
}

export function isRestOver(rest: RestState, now: number): boolean {
  return rest.endsAt <= now;
}

/** ±15 s buttons: moves the end and the shown length together; can't go below now / zero. */
export function adjustRest(rest: RestState, deltaSec: number, now: number): RestState {
  const endsAt = Math.max(now, rest.endsAt + deltaSec * 1000);
  const totalSec = Math.max(0, rest.totalSec + deltaSec);
  return { endsAt, totalSec };
}

/**
 * The device clock was set back (a manual change, a network time correction)
 * between two reads: move the deadline back by the same amount, so the rest
 * keeps counting down from where it was. Without this, `remainingSec` clamps
 * to the rest's length and the timer sits at full length until the wall clock
 * catches up. A forward jump can't be told apart from a locked phone, so it
 * is left alone (the rest really did run while she was away).
 */
export function followClockBack(rest: RestState, prevNow: number, now: number): RestState {
  if (!(now < prevNow)) return rest;
  return { endsAt: rest.endsAt - (prevNow - now), totalSec: rest.totalSec };
}

// ── Persistence ────────────────────────────────────────────────────────────
// One running rest per account, tied to the workout it belongs to, so a
// reload or an app restart picks it up and nobody else on the device does.

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY_PREFIX = "aithos.rest.v1:";

type Stored = RestState & { workoutLogId: number };

function keyFor(ownerId: string | number): string {
  return `${KEY_PREFIX}${ownerId}`;
}

export function saveRest(store: KV | null, ownerId: string | number, workoutLogId: number, rest: RestState | null): void {
  if (!store) return;
  try {
    if (!rest) {
      store.removeItem(keyFor(ownerId));
      return;
    }
    const value: Stored = { workoutLogId, endsAt: rest.endsAt, totalSec: rest.totalSec };
    store.setItem(keyFor(ownerId), JSON.stringify(value));
  } catch {
    // Storage full, blocked or private mode: the rest still runs in memory.
  }
}

/** The account's rest for this workout if it is still running; otherwise null (and an ended one is cleared). */
export function loadRest(store: KV | null, ownerId: string | number, workoutLogId: number, now: number): RestState | null {
  if (!store) return null;
  try {
    const raw = store.getItem(keyFor(ownerId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Stored>;
    if (
      typeof v?.endsAt !== "number" || !Number.isFinite(v.endsAt) ||
      typeof v.totalSec !== "number" || !Number.isFinite(v.totalSec) || v.totalSec < 0 ||
      v.workoutLogId !== workoutLogId
    ) {
      return null;
    }
    // A rest never has more left than its length: if the clock was set back
    // since it was saved, it restarts from its length rather than freezing.
    const rest: RestState = { endsAt: Math.min(v.endsAt, now + v.totalSec * 1000), totalSec: v.totalSec };
    if (isRestOver(rest, now)) {
      store.removeItem(keyFor(ownerId));
      return null;
    }
    return rest;
  } catch {
    return null;
  }
}
