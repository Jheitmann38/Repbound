// Tracks local saves that haven't finished yet, so an app-initiated reload (update, restart) never cuts one off.
// QA 016/018: a reload started while an IndexedDB write is in flight can abort that write.
// No DOM or React here, so update.ts and unit tests can import it.

/** Live set of saves in flight. Each entry removes itself when it settles, so nothing accumulates. */
const inFlight = new Set<Promise<void>>();

/** Registers a save. Returns the same promise. */
export function trackWrite<T>(p: Promise<T>): Promise<T> {
  const settled: Promise<void> = p.then(
    () => undefined,
    () => undefined,
  );
  inFlight.add(settled);
  void settled.then(() => inFlight.delete(settled));
  return p;
}

/** Number of saves still in flight right now. */
export const writesInFlight = (): number => inFlight.size;

/**
 * Waits until no save is in flight, re-checking the live set after each wake-up, so saves queued while
 * waiting are waited for too. Resolves true when clear, false if saves are still pending at the deadline.
 */
export async function waitForWrites(timeoutMs = 2000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (inFlight.size > 0) {
    const left = deadline - Date.now();
    if (left <= 0) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((r) => (timer = setTimeout(r, left)));
    await Promise.race([Promise.all([...inFlight]), timeout]);
    clearTimeout(timer);
  }
  return true;
}

// ---------------------------------------------------------------- records whose last save failed (relay 047)
// A failed save has already settled, so it is no longer "in flight". The change still lives in memory only, and
// any reload would discard it. The store keeps the keys here, so the reload gate can read them without React and
// whether or not the warning is on screen.

const unsaved = new Set<string>();
const changeListeners = new Set<(count: number) => void>();
const attentionListeners = new Set<() => void>();
const changed = () => {
  for (const f of changeListeners) f(unsaved.size);
};

export function markUnsaved(key: string): void {
  if (unsaved.has(key)) return;
  unsaved.add(key);
  changed();
}
/** True if the key was unsaved. */
export function markSaved(key: string): boolean {
  const had = unsaved.delete(key);
  if (had) changed();
  return had;
}
export function clearUnsaved(): void {
  if (!unsaved.size) return;
  unsaved.clear();
  changed();
}
export const unsavedCount = (): number => unsaved.size;
export const unsavedKeys = (): string[] => [...unsaved];
export function onUnsavedChange(fn: (count: number) => void): () => void {
  changeListeners.add(fn);
  return () => void changeListeners.delete(fn);
}
/** Asks the app to show the save warning again (e.g. after it was hidden), so Try again is within reach. */
export function requestUnsavedAttention(): void {
  for (const f of attentionListeners) f();
}
export function onUnsavedAttention(fn: () => void): () => void {
  attentionListeners.add(fn);
  return () => void attentionListeners.delete(fn);
}
