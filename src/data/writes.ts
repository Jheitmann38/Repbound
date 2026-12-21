// Tracks local saves that haven't finished yet, so an app-initiated reload (update, restart) can let them land first.
// QA 016: a reload started while an IndexedDB write is still in flight can abort that write.
// No DOM or React here, so update.ts and unit tests can import it.

let pending: Promise<unknown> = Promise.resolve();
let count = 0;

/** Registers a save. Returns the same promise. */
export function trackWrite<T>(p: Promise<T>): Promise<T> {
  count++;
  const settled = p.then(
    () => undefined,
    () => undefined,
  );
  void settled.then(() => count--);
  pending = Promise.all([pending, settled]);
  return p;
}

/** Number of saves still in flight. */
export const writesInFlight = (): number => count;

/** Resolves once every save registered so far has finished (or failed), or after `timeoutMs`, whichever is first. */
export function writesSettled(timeoutMs = 2000): Promise<void> {
  return Promise.race([pending.then(() => undefined), new Promise<void>((r) => setTimeout(r, timeoutMs))]);
}
