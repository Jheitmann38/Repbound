// Relay 071 (Grok F-070-1): a press that BEGINS while the Developer menu is guarded (right after the five-tap entry)
// must never act on release, however long it is held, by touch or mouse, with one finger or two. Cancelled presses and
// lost focus recover (no stuck menu), and a deliberate press after the guard acts exactly once. Touch presses are
// real Chromium touch input via CDP Input.dispatchTouchEvent (hasTouch/isMobile); mouse presses via page.mouse.
// Simulated in desktop Chromium only, not a real iPhone. Fictional data only.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';
import { waitUntil } from './wait.mjs';

let server, browser, base;
before(async () => {
  server = await startServer(0);
  base = `http://127.0.0.1:${server.address().port}/Repbound/`;
  browser = await chromium.launch(process.env.REPBOUND_E2E_CHANNEL ? { channel: process.env.REPBOUND_E2E_CHANNEL } : {});
});
after(async () => {
  await browser?.close();
  server?.close();
});

const GAP = 120;
const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

async function open({ touch, viewport = { width: 390, height: 844 } }) {
  const context = await browser.newContext(touch ? { viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const n = { loads: 0 };
  page.on('load', () => n.loads++);
  await page.goto(base);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  n.loads = 0;
  const cdp = touch ? await context.newCDPSession(page) : null;
  return { context, page, errors, n, cdp };
}
/** Five quick taps (or clicks) on the version number: the Developer menu opens guarded. */
async function fiveTapEntry({ page, cdp }) {
  await page.getByRole('navigation').getByRole('link', { name: /^Settings/ }).click();
  const v = page.getByTestId('app-version');
  await v.scrollIntoViewIfNeeded();
  const p = center(await v.boundingBox());
  for (let i = 0; i < 5; i++) {
    if (cdp) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(GAP);
  }
  await page.getByRole('heading', { name: 'Developer' }).waitFor();
  assert.equal(await armed(page), 'no', 'guarded after the five-tap entry');
}
const armed = (page) => page.getByTestId('dev-menu').getAttribute('data-armed');
async function pointOf(page, name) {
  const b = page.getByRole('button', { name });
  await b.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  return center(await b.boundingBox());
}
const touchStart = (cdp, points) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
const touchEnd = (cdp) => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const touchCancel = (cdp) => cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });

/** Nothing happened: no reload or restart, no navigation, no check/update message, no copy. */
async function nothingHappened(page, n, label) {
  assert.equal(n.loads, 0, `${label}: no reload or restart`);
  assert.equal(await page.evaluate(() => location.hash), '#/settings/developer', `${label}: no navigation`);
  assert.deepEqual(await page.locator('.dev-msg').allInnerTexts(), [], `${label}: no check, update or restart message`);
  assert.equal(await page.getByText(/Diagnostics copied|Couldn't copy/).count(), 0, `${label}: nothing copied`);
}
const waitArmed = (page) => waitUntil(page, () => document.querySelector('[data-testid="dev-menu"]')?.dataset.armed === 'yes', 3000);
/** A deliberate action after the guard fires exactly once. */
async function deliberateRestartOnce(ctx, how) {
  const { page, n, cdp } = ctx;
  await waitArmed(page);
  const p = await pointOf(page, 'Restart app');
  const press = how === 'touch' ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y);
  await Promise.all([page.waitForEvent('load'), press]);
  await page.waitForTimeout(1500);
  assert.equal(n.loads, 1, 'a deliberate Restart after the guard restarts exactly once');
  void cdp;
}

for (const viewport of [{ width: 390, height: 844 }, { width: 375, height: 667 }]) {
  test(`071 ${viewport.width}px touch: hold Restart 1.5 s from inside the lockout, release: nothing; a later deliberate tap restarts once`, async () => {
    const ctx = await open({ touch: true, viewport });
    await fiveTapEntry(ctx);
    const p = await pointOf(ctx.page, 'Restart app');
    await touchStart(ctx.cdp, [{ x: p.x, y: p.y, id: 1 }]);
    await ctx.page.waitForTimeout(1500);
    const heldState = await armed(ctx.page);
    await touchEnd(ctx.cdp);
    await ctx.page.waitForTimeout(600);
    await nothingHappened(ctx.page, ctx.n, 'held touch release');
    assert.equal(heldState, 'no', 'never arms while the finger is down');
    await deliberateRestartOnce(ctx, 'touch');
    assert.deepEqual(ctx.errors, []);
    await ctx.context.close();
  });
}

test('071 touch: hold Restart 2.5 s, release: nothing while held or on release', async () => {
  const ctx = await open({ touch: true });
  await fiveTapEntry(ctx);
  const p = await pointOf(ctx.page, 'Restart app');
  await touchStart(ctx.cdp, [{ x: p.x, y: p.y, id: 1 }]);
  await ctx.page.waitForTimeout(2500);
  await nothingHappened(ctx.page, ctx.n, 'while held');
  const heldState = await armed(ctx.page);
  await touchEnd(ctx.cdp);
  await ctx.page.waitForTimeout(1500);
  await nothingHappened(ctx.page, ctx.n, 'after release');
  assert.equal(heldState, 'no', 'never arms while the finger is down');
  assert.equal(await armed(ctx.page), 'yes', 'arms after the release and a quiet period');
  assert.deepEqual(ctx.errors, []);
  await ctx.context.close();
});

test('071 touch: two overlapping fingers on Restart and Check begun in the lockout, released after it: nothing', async () => {
  const ctx = await open({ touch: true });
  await fiveTapEntry(ctx);
  const r = await pointOf(ctx.page, 'Restart app');
  const c = await pointOf(ctx.page, 'Check for updates');
  await touchStart(ctx.cdp, [{ x: r.x, y: r.y, id: 1 }]);
  await ctx.page.waitForTimeout(300);
  await touchStart(ctx.cdp, [
    { x: r.x, y: r.y, id: 1 },
    { x: c.x, y: c.y, id: 2 },
  ]);
  await ctx.page.waitForTimeout(1500);
  const heldState = await armed(ctx.page);
  await touchEnd(ctx.cdp);
  await ctx.page.waitForTimeout(1500);
  await nothingHappened(ctx.page, ctx.n, 'two-finger release');
  assert.equal(heldState, 'no', 'never arms while fingers are down');
  await deliberateRestartOnce(ctx, 'touch');
  assert.deepEqual(ctx.errors, []);
  await ctx.context.close();
});

test('071 touch: a press cancelled in the lockout recovers (no stuck menu); a later deliberate tap restarts once', async () => {
  const ctx = await open({ touch: true });
  await fiveTapEntry(ctx);
  const p = await pointOf(ctx.page, 'Restart app');
  await touchStart(ctx.cdp, [{ x: p.x, y: p.y, id: 1 }]);
  await ctx.page.waitForTimeout(300);
  await touchCancel(ctx.cdp);
  await waitArmed(ctx.page);
  await nothingHappened(ctx.page, ctx.n, 'cancelled press');
  await deliberateRestartOnce(ctx, 'touch');
  assert.deepEqual(ctx.errors, []);
  await ctx.context.close();
});

for (const name of ['Restart app', 'Check for updates', 'Copy diagnostics', 'Back']) {
  test(`071 mouse: hold ${name} 1.5 s from inside the lockout, release: nothing`, async () => {
    const ctx = await open({ touch: false });
    await fiveTapEntry(ctx);
    const p = await pointOf(ctx.page, name);
    await ctx.page.mouse.move(p.x, p.y);
    await ctx.page.mouse.down();
    await ctx.page.waitForTimeout(1500);
    const heldState = await armed(ctx.page);
    await ctx.page.mouse.up();
    await ctx.page.waitForTimeout(600);
    await nothingHappened(ctx.page, ctx.n, `held ${name} release`);
    assert.equal(heldState, 'no', 'never arms while the button is down');
    if (name === 'Restart app') await deliberateRestartOnce(ctx, 'mouse');
    assert.deepEqual(ctx.errors, []);
    await ctx.context.close();
  });
}

test('071 mouse: lost focus during a held press recovers (menu arms), the old press still does nothing on release; keyboard and a later click work', async () => {
  const ctx = await open({ touch: false });
  const { page, n } = ctx;
  await fiveTapEntry(ctx);
  const p = await pointOf(page, 'Restart app');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); // simulated focus loss (e.g. a system sheet)
  await waitArmed(page); // not stuck
  await page.mouse.up(); // release of the press begun while guarded
  await page.waitForTimeout(600);
  await nothingHappened(page, n, 'release after lost focus');
  // Keyboard after the quiet period works.
  await page.getByRole('button', { name: 'Check for updates' }).focus();
  await page.keyboard.press('Enter');
  await page.getByText('You have the latest version.').waitFor({ timeout: 20_000 });
  assert.equal(n.loads, 0);
  await deliberateRestartOnce(ctx, 'mouse');
  assert.deepEqual(ctx.errors, []);
  await ctx.context.close();
});

test('071 touch: a quick press released inside the lockout is still swallowed; scrolling still works while guarded', async () => {
  const ctx = await open({ touch: true, viewport: { width: 375, height: 667 } });
  const { page, n, cdp } = ctx;
  await fiveTapEntry(ctx);
  const p = await pointOf(page, 'Restart app');
  await touchStart(cdp, [{ x: p.x, y: p.y, id: 1 }]);
  await page.waitForTimeout(200);
  await touchEnd(cdp);
  await page.waitForTimeout(100);
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 200); // the guard never blocks scrolling (no preventDefault on presses or wheel)
  await waitUntil(page, (y) => window.scrollY !== y, 2000, before);
  await page.waitForTimeout(1200);
  await nothingHappened(page, n, 'quick press in lockout');
  assert.equal(await armed(page), 'yes');
  assert.deepEqual(ctx.errors, []);
  await ctx.context.close();
});

// Relay 075 (Grok G-074-1): re-entry by address during the lockout. The render decides "guarded"; if the quiet time
// ends before the effect runs, the effect must still start from the render's decision and arm, never leave the hint
// and aria-disabled stuck. The boundary is forced deterministically: Date.now jumps 1 s forward from the first call
// made once the Developer screen is in the DOM (after the render, at the effect), and never back.
const guardDisplay = (page) =>
  page.evaluate(() => ({
    armed: document.querySelector('[data-testid="dev-menu"]')?.dataset.armed,
    hint: document.body.innerText.includes('Buttons turn on once you stop tapping.'),
    ariaDisabled: document.querySelectorAll('[data-testid="dev-menu"] [aria-disabled="true"]').length,
  }));
async function leaveAndReenterByAddress(page, { skewAtEffect }) {
  await page.evaluate((skew) => {
    location.hash = '#/settings';
    if (!skew) return;
    const real = Date.now.bind(Date);
    let jumped = false;
    Date.now = () => {
      if (!jumped && document.querySelector('[data-testid="dev-menu"]')) jumped = true;
      return real() + (jumped ? skew : 0);
    };
  }, skewAtEffect ? 1000 : 0);
  await page.getByRole('heading', { name: 'Settings' }).waitFor();
  const firstRender = page.evaluate(
    () =>
      new Promise((resolve) => {
        new MutationObserver((_, o) => {
          const m = document.querySelector('[data-testid="dev-menu"]');
          if (m) {
            o.disconnect();
            resolve(m.dataset.armed);
          }
        }).observe(document.body, { childList: true, subtree: true });
      }),
  );
  await page.evaluate(() => (location.hash = '#/settings/developer'));
  return firstRender;
}

test('075 G-074-1: quiet time ends between render and effect on re-entry: arms, hint and aria-disabled clear together', async () => {
  const ctx = await open({ touch: true });
  await fiveTapEntry(ctx);
  const rendered = await leaveAndReenterByAddress(ctx.page, { skewAtEffect: true });
  assert.equal(rendered, 'no', 'the render saw the lockout (boundary really crossed after the render)');
  await ctx.page.waitForTimeout(1500);
  assert.deepEqual(await guardDisplay(ctx.page), { armed: 'yes', hint: false, ariaDisabled: 0 }, 'armed, no hint, no aria-disabled');
  await nothingHappened(ctx.page, ctx.n, 're-entry');
  await deliberateRestartOnce(ctx, 'touch');
  assert.deepEqual(ctx.errors, []);
  await ctx.context.close();
});

test('075 re-entry by address inside the lockout: guarded and consistent; a held Restart does nothing; then arms and acts once', async () => {
  const ctx = await open({ touch: true });
  await fiveTapEntry(ctx);
  const rendered = await leaveAndReenterByAddress(ctx.page, { skewAtEffect: false });
  assert.equal(rendered, 'no', 'reopened guarded');
  const g = await guardDisplay(ctx.page);
  assert.equal(g.armed, 'no');
  assert.equal(g.hint, true, 'hint shown while guarded');
  assert.ok(g.ariaDisabled >= 4, 'every action is aria-disabled while guarded');
  const p = await pointOf(ctx.page, 'Restart app');
  await touchStart(ctx.cdp, [{ x: p.x, y: p.y, id: 1 }]);
  await ctx.page.waitForTimeout(1500);
  const heldState = await armed(ctx.page);
  await touchEnd(ctx.cdp);
  await ctx.page.waitForTimeout(1200);
  await nothingHappened(ctx.page, ctx.n, 'held Restart after re-entry');
  assert.equal(heldState, 'no', 'never arms while the finger is down');
  assert.deepEqual(await guardDisplay(ctx.page), { armed: 'yes', hint: false, ariaDisabled: 0 }, 'armed state, hint and aria-disabled agree');
  await deliberateRestartOnce(ctx, 'touch');
  assert.deepEqual(ctx.errors, []);
  await ctx.context.close();
});
