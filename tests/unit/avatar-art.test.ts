// Supplied avatar artwork (relay 025): validation, build-time inlining and all 1,024 gear selections.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ART_PARTS, GENERATED, loadArt, renderModule, validateSvg } from '../../scripts/avatar-art.mjs';
import { avatarFor, COSMETIC_TIERS, type CosmeticSlot } from '../../src/domain/game/index.ts';
import { Avatar, avatarLayers } from '../../src/ui/Avatar.tsx';
import { AVATAR_ART, AVATAR_ART_PARTS } from '../../src/ui/avatarArt.generated.ts';

// The relay 024 stack (back to front), with the slot that switches each layer. null = always drawn.
const STACK: [layer: string, slot: CosmeticSlot | null][] = [
  ['wings-back', 'wings'], ['circlet-back', 'circlet'], ['mantle-back', 'mantle'], ['hood-back', 'hood'], ['body', null],
  ['boots', 'boots'], ['mantle-collar', 'mantle'], ['shoulders', 'shoulders'], ['emblem', 'emblem'], ['gauntlets', 'gauntlets'],
  ['eyes', null], ['mask', 'mask'], ['hood', 'hood'], ['helm', 'helm'], ['circlet', 'circlet'],
];
const PART: Record<string, string> = {
  'wings-back': 't06-steel-wings', 'circlet-back': 't10-star-circlet-back', 'mantle-back': 't01-ash-mantle-back', 'hood-back': 't03-coal-veil-back',
  body: 'base-body', boots: 't09-anvil-boots', 'mantle-collar': 't01-ash-mantle-front', shoulders: 't05-scale-armor', emblem: 't04-forge-emblem',
  gauntlets: 't07-iron-gauntlets', mask: 't02-cinder-mask', hood: 't03-coal-veil-front', helm: 't08-sunburst-helm',
};
const svg = (inner: string, attrs = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240"') => `<svg ${attrs}>${inner}</svg>`;

test('all 15 supplied layers pass validation and the inlined module matches the files', () => {
  const art = loadArt();
  assert.equal(ART_PARTS.length, 15);
  assert.deepEqual([...AVATAR_ART_PARTS], ART_PARTS);
  assert.equal(readFileSync(GENERATED, 'utf8'), renderModule(art), 'run npm run build to regenerate');
  for (const p of AVATAR_ART_PARTS) {
    assert.ok(AVATAR_ART[p].startsWith('<'), p);
    assert.doesNotMatch(AVATAR_ART[p], /<svg|preview|\.png|href|<script|<text|<title|<image|<animate|<style|\bid=/i, p);
  }
});

test('validator rejects unsafe or off-spec SVG', () => {
  const ok = svg('<path fill="#111" d="M0 0L1 1Z"/>');
  assert.equal(validateSvg('ok', ok), '<path fill="#111" d="M0 0L1 1Z"/>');
  const bad: [string, string][] = [
    ['script', svg('<script>alert(1)</script>')],
    ['event handler', svg('<path onload="x()" d="M0 0Z"/>')],
    ['foreignObject', svg('<foreignObject></foreignObject>')],
    ['external href', svg('<use href="https://example.com/a.svg#x"/>')],
    ['xlink', svg('<path xlink:href="#a" d="M0 0Z"/>')],
    ['image', svg('<image href="data:image/png;base64,AA"/>')],
    ['text', svg('<text>hi</text>')],
    ['title', svg('<title>x</title>')],
    ['animation', svg('<animate attributeName="opacity"/>')],
    ['style element', svg('<style>path{}</style>')],
    ['style attribute', svg('<path style="fill:red" d="M0 0Z"/>')],
    ['id', svg('<g id="x"></g>')],
    ['external url()', svg('<path fill="url(https://e.com/x)" d="M0 0Z"/>')],
    ['stray text', svg('hello<path d="M0 0Z"/>')],
    ['comment', svg('<!-- x --><path d="M0 0Z"/>')],
    ['wrong viewBox', svg('<path d="M0 0Z"/>', 'viewBox="0 0 100 100"')],
    ['outer size', svg('<path d="M0 0Z"/>', 'viewBox="0 0 200 240" width="200"')],
    ['unclosed', svg('<g><path d="M0 0Z"/>')],
    ['over budget', svg(`<path d="M0 0${' L1 1'.repeat(5000)}Z"/>`)],
  ];
  for (const [why, src] of bad) assert.throws(() => validateSvg(why, src), Error, why);
});

test('all 1,024 gear selections: expected layers, 024 order, crown variant, eyes and label', () => {
  const slots = COSMETIC_TIERS.map((c) => c.slot);
  for (let mask = 0; mask < 1 << 10; mask++) {
    const on = new Set(slots.filter((_, i) => mask & (1 << i)));
    const want = STACK.filter(([, s]) => s === null || on.has(s)).map(([l]) => l);
    const layers = avatarLayers(on);
    assert.deepEqual(layers.map((l) => l.layer), want, `selection ${mask}`);
    for (const l of layers) {
      if (l.layer === 'eyes') assert.equal(l.part, null);
      else if (l.layer === 'circlet') assert.equal(l.part, on.has('helm') ? 't10-star-circlet-on-helm' : 't10-star-circlet-on-head');
      else assert.equal(l.part, PART[l.layer], l.layer);
    }

    // Rendered markup at level 51 with the other tiers hidden.
    const hidden = COSMETIC_TIERS.filter((c) => !on.has(c.slot)).map((c) => c.tier);
    const state = avatarFor(25_000, { hidden });
    const html = renderToStaticMarkup(createElement(Avatar, { state }));
    assert.deepEqual([...html.matchAll(/data-layer="([^"]+)"/g)].map((m) => m[1]), want, `rendered ${mask}`);
    const parts = [...html.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(parts, layers.filter((l) => l.part).map((l) => l.part));
    for (const p of parts) assert.ok(html.includes(AVATAR_ART[p as keyof typeof AVATAR_ART]), `inlined ${p}`);
    assert.equal(html.match(/<svg/g)?.length, 1, 'one svg; layers are inlined groups');
    assert.match(html, /viewBox="0 0 200 240"/);
    // Aura and ground shadow come first, eyes inside x89–97 / 103–111, y46–49.
    assert.ok(html.indexOf('av-aura') < html.indexOf('av-ground') && html.indexOf('av-ground') < html.indexOf('data-layer='));
    const eyes = [...html.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
    assert.deepEqual(eyes, [[89, 46, 8, 3], [103, 46, 8, 3]]);
    const worn = state.cosmetics.filter((c) => c.equipped).map((c) => c.name);
    assert.match(html, new RegExp(`aria-label="Ascendant, level 51\\. [^."]+\\. ${worn.length ? `Wearing ${worn.join(', ')}\\.` : 'No gear shown\\.'}"`));
  }
});

test('the body layer is identical at every level; gear never changes it', () => {
  const body = `<g data-layer="body" data-part="base-body">${AVATAR_ART['base-body']}</g>`;
  for (const xp of [0, 500, 3_500, 8_500, 24_500, 100_000]) {
    const html = renderToStaticMarkup(createElement(Avatar, { state: avatarFor(xp, undefined) }));
    assert.equal(html.split(body).length, 2, `body once and unchanged @${xp}`);
  }
});
