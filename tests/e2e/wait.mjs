// Shared e2e wait helper (relay 063).
// page.waitForFunction checks the truthiness of the predicate's return value without awaiting it. An async predicate
// returns a Promise, which is always truthy, so the wait passes on its first call even when the promise resolves to
// false. Use waitUntil for any async page condition: it awaits each result and polls until it is truthy or times out.

/** Polls `fn` in the page, awaiting each result, until it is truthy. Throws after `timeout` ms. */
export async function waitUntil(page, fn, timeout = 20_000, arg) {
  const end = Date.now() + timeout;
  while (!(await page.evaluate(fn, arg))) {
    if (Date.now() > end) throw new Error(`waitUntil timed out after ${timeout} ms: ${fn}`);
    await page.waitForTimeout(100);
  }
}
