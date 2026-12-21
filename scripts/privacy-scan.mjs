// Static checks for resources loaded from another host (Q22, relay 045). Pure text in, findings out, so inert
// fixtures can test it. It reads literal URLs only; a URL built at runtime is stopped by the page's CSP instead.

/** http:, https: or protocol-relative (//host), at the start of a value or after a srcSet comma, quote or space. */
const EXTERNAL = /(?:^|[\s,"'`({])(?:https?:)?\/\/[^\s/]/i;
const VALUE = String.raw`("[^"]*"|'[^']*'|\x60[^\x60]*\x60|\{(?:[^{}]|\{[^{}]*\})*\})`;
const NAMES = 'src|srcset|imagesrcset|poster';
const PATTERNS = [
  new RegExp(String.raw`(?<![\w-])(?:${NAMES})\s*=\s*${VALUE}`, 'gi'), // <img src="…">, <iframe src={…}>, el.src = "…"
  new RegExp(String.raw`(?<![\w-])["']?(?:${NAMES})["']?\s*:\s*${VALUE}`, 'gi'), // jsx("img", { src: "…" }) in built code
  new RegExp(String.raw`setAttribute\(\s*["'](?:${NAMES})["']\s*,\s*${VALUE}`, 'gi'),
  new RegExp(String.raw`<object\b[^>]*?\sdata\s*=\s*${VALUE}`, 'gi'),
  new RegExp(String.raw`<(?:image|use|feImage)\b[^>]*?\s(?:xlink:?)?href\s*=\s*${VALUE}`, 'gi'),
  new RegExp(String.raw`\burl\(\s*("[^"]*"|'[^']*'|[^)"']*)\s*\)`, 'gi'),
];

/** Every literal image, frame, media, object or CSS resource in `text` that points at another host. */
export function externalResources(text) {
  const out = [];
  for (const re of PATTERNS) for (const m of text.matchAll(re)) if (EXTERNAL.test(m[1])) out.push(m[0].replace(/\s+/g, ' ').slice(0, 120));
  // Unquoted HTML attributes: <img src=//host/x.png>
  for (const m of text.matchAll(new RegExp(String.raw`<\w+\b[^>]*?\s(?:${NAMES})=((?:https?:)?//[^\s>]+)`, 'gi'))) out.push(m[0].slice(0, 120));
  return out;
}
