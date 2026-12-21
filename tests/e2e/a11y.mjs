// Automated accessibility probe for the e2e suite (Phase 4, Q21). No external tools: names come from Chromium's
// computed accessibility tree (CDP), the rest from computed styles. This is an automated screen, not a substitute
// for VoiceOver on a real iPhone (see docs/IPHONE_TEST.md).

const INTERACTIVE = new Set(['button', 'link', 'textbox', 'searchbox', 'spinbutton', 'combobox', 'checkbox', 'radio', 'switch', 'tab', 'slider', 'menuitem', 'option']);

/** Interactive accessibility-tree nodes with no computed name. */
export async function unnamedControls(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    return nodes
      .filter((n) => !n.ignored && INTERACTIVE.has(n.role?.value) && !String(n.name?.value ?? '').trim())
      .map((n) => `${n.role.value}#${n.backendDOMNodeId}`);
  } finally {
    await cdp.detach();
  }
}

/** Visible text below WCAG 1.4.3 contrast, controls below the WCAG 2.5.8 24×24 px target minimum, missing lang. */
export function pageProbe() {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const blend = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  });
  // Effective background: stack of ancestor background colours. Elements over images/gradients are skipped (unknown).
  const background = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage && s.backgroundImage !== 'none') return null;
      const c = parse(s.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (const l of layers.reverse()) bg = blend(l, bg);
    return bg;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && !el.closest('[aria-hidden="true"],[hidden],[inert]');
  };
  const label = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;

  const contrast = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const el = t.parentElement;
    if (!el || seen.has(el) || !t.textContent.trim() || !visible(el)) continue;
    seen.add(el);
    if (el.closest('button:disabled,[aria-disabled="true"],input:disabled')) continue; // WCAG exempts inactive controls
    const s = getComputedStyle(el);
    const fg = parse(s.color);
    const bg = background(el);
    if (!fg || !bg) continue;
    const L1 = lum(blend({ ...fg, a: fg.a * Number(s.opacity || 1) }, bg));
    const L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(s.fontSize);
    const large = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need) contrast.push(`${label(el)} ${ratio.toFixed(2)}:1 < ${need}:1 (${px}px)`);
  }

  const targets = [];
  const small44 = [];
  for (const el of document.querySelectorAll('button, a[href], summary, input:not([type=hidden]), select, textarea, [role=button], [role=radio], [role=tab], [role=switch], [role=checkbox]')) {
    if (!visible(el) || el.disabled) continue;
    // A control inside a label is sized by its label (e.g. visually hidden radio in a segmented control).
    const box = (el.closest('label') ?? el).getBoundingClientRect();
    const inline = getComputedStyle(el).display === 'inline' && el.closest('p, li'); // WCAG 2.5.8 inline exception
    if (inline) continue;
    if (box.width < 24 || box.height < 24) targets.push(`${label(el)} ${Math.round(box.width)}×${Math.round(box.height)}`);
    else if (box.width < 44 || box.height < 44) small44.push(`${label(el)} ${Math.round(box.width)}×${Math.round(box.height)}`);
  }
  // ARIA structure (F-07): rows only inside a table/grid and holding cells; list items only inside a list;
  // a table/list has the right children.
  const structure = [];
  const roleOf = (el) => el.getAttribute('role') || ({ UL: 'list', OL: 'list', LI: 'listitem', TABLE: 'table', TR: 'row', TD: 'cell', TH: 'columnheader' })[el.tagName] || '';
  for (const el of document.querySelectorAll('[role=row],[role=table],[role=grid],[role=listitem],[role=list]')) {
    if (!visible(el)) continue;
    const r = roleOf(el);
    if (r === 'row') {
      if (!el.closest('[role=table],[role=grid],[role=treegrid],table')) structure.push(`row outside a table: ${label(el)}`);
      if (![...el.children].some((c) => ['cell', 'gridcell', 'columnheader', 'rowheader'].includes(roleOf(c)))) structure.push(`row without cells: ${label(el)}`);
    }
    if ((r === 'table' || r === 'grid') && [...el.children].some((c) => !['row', 'rowgroup', 'caption'].includes(roleOf(c)))) structure.push(`${r} with non-row children: ${label(el)}`);
    if (r === 'list' && el.getAttribute('role') === 'list' && [...el.children].some((c) => roleOf(c) !== 'listitem')) structure.push(`list with non-item children: ${label(el)}`);
    if (r === 'listitem' && el.getAttribute('role') === 'listitem' && !['list'].includes(roleOf(el.parentElement))) structure.push(`listitem outside a list: ${label(el)}`);
  }
  return { lang: document.documentElement.lang, h1: document.querySelectorAll('h1').length, contrast, targets, small44, structure };
}

/** Tab through the page; every element that takes keyboard focus must show a visible focus indicator. */
export async function focusIndicators(page, max = 40) {
  const missing = [];
  let count = 0;
  // Start sequential focus at the top of the document, not after the last-clicked control.
  await page.evaluate(() => {
    const s = document.createElement('span');
    s.id = 'a11y-focus-start';
    s.tabIndex = -1;
    document.body.prepend(s);
    s.focus();
  });
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const shown = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none');
      return { shown, id: `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}"`, key: el.outerHTML.slice(0, 80) };
    });
    if (!r) break;
    count++;
    if (!r.shown) missing.push(r.id);
  }
  await page.evaluate(() => document.getElementById('a11y-focus-start')?.remove());
  return { count, missing };
}
