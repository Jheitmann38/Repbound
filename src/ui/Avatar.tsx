import type { ReactNode } from 'react';
import type { AvatarState, CosmeticSlot } from '../domain/game/index.ts';

// Original, symbolic avatar (spec §8): a hooded forge guardian drawn as flat, faceted SVG with layered gear.
// Art direction (product QA 022): grounded stance, shaped boots, articulated gloves, faceted hood, folded cloak,
// charcoal and warm gold with subtle highlights, swept wing plates, helm and circlet integrated with the head.
// The body is identical at every level; gear only adds layers. Colors come from CSS so both themes work.

/** Mirrors every "x y" pair across the figure's centre line (x = 100). */
const mirror = (d: string) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x: string, y: string) => `${200 - Number(x)} ${y}`);
const pair = (d: string, cls: string): ReactNode => (
  <>
    <path className={cls} d={d} />
    <path className={cls} d={mirror(d)} />
  </>
);

// ---- Base figure (always drawn, never changes with progress)
const LEG = 'M 82 146 L 99 146 L 98 172 L 96 198 L 80 198 L 80 172 Z';
const BOOT = 'M 81 194 L 96 194 L 97 210 L 100 222 L 73 222 L 74 214 L 80 208 Z';
const ARM = 'M 72 82 L 59 86 L 52 108 L 48 128 L 47 144 L 62 145 L 65 128 L 70 110 L 75 98 Z';
const GLOVE = 'M 46 142 L 63 143 L 65 152 L 63 160 L 60 167 L 57 160 L 54 168 L 51 160 L 47 165 L 44 155 Z';
const TORSO = 'M 70 80 L 130 80 L 124 108 L 118 134 L 118 148 L 82 148 L 82 134 L 76 108 Z';

function Body() {
  return (
    <g className="av-body">
      {pair(LEG, 'b-cloth')}
      {pair(BOOT, 'b-boot')}
      {pair('M 82 202 L 96 202 M 81 208 L 97 208', 'b-wrap')}
      {pair('M 83 168 L 97 168 M 84 176 L 97 176', 'b-wrap')}
      {pair(ARM, 'b-cloth')}
      {pair('M 55 118 L 67 120 M 53 128 L 65 130', 'b-wrap')}
      {pair(GLOVE, 'b-glove')}
      {pair('M 50 150 L 62 151 M 55 158 L 56 152 M 59 158 L 60 152', 'b-line')}
      <path className="b-cloth" d={TORSO} />
      <path className="b-hi" d="M 76 86 L 92 86 L 86 120 L 80 108 Z" />
      <path className="b-line" d="M 100 86 L 100 130 M 84 104 L 100 112 L 116 104" />
      <path className="b-ember" d="M 91 146 L 109 146 L 107 186 L 100 178 L 93 186 Z" />
      <path className="b-sash" d="M 80 130 L 120 130 L 120 146 L 80 146 Z" />
      <path className="b-line" d="M 80 136 L 120 140 M 84 146 L 118 132" />
      <path className="b-cloth" d="M 92 66 L 108 66 L 110 84 L 90 84 Z" />
      <path className="b-head" d="M 86 46 Q 86 28 100 28 Q 114 28 114 46 L 112 58 L 100 70 L 88 58 Z" />
      <path className="b-wrapfill" d="M 86 44 Q 86 28 100 28 Q 114 28 114 44 L 112 40 Q 100 34 88 40 Z" />
    </g>
  );
}

// ---- Gear drawn behind the body
// Swept wing plates, lowest first so the upper plates overlap them.
const WING_BLADES = [
  'M 82 108 L 30 98 L 18 106 L 34 116 L 82 116 Z',
  'M 82 102 L 36 70 L 22 70 L 32 90 L 80 110 Z',
  'M 84 98 L 52 48 L 38 42 L 44 66 L 80 106 Z',
  'M 86 94 L 72 40 L 60 26 L 60 52 L 80 102 Z',
];
const WING_EDGES = 'M 30 98 L 18 106 M 36 70 L 22 70 M 52 48 L 38 42 M 72 40 L 60 26';

const BACK: Partial<Record<CosmeticSlot, ReactNode>> = {
  circlet: (
    <>
      <path className="g-ember" d="M 72 84 L 128 84 L 146 160 L 152 218 L 126 200 L 114 222 L 100 196 L 86 222 L 74 200 L 48 218 L 54 160 Z" />
      <path className="g-fold" d="M 80 100 L 66 200 M 120 100 L 134 200 M 100 96 L 100 190" />
      <path className="g-trim-line" d="M 54 160 L 48 218 L 74 200 L 86 222 L 100 196 L 114 222 L 126 200 L 152 218 L 146 160" />
    </>
  ),
  wings: (
    <>
      {WING_BLADES.map((d, i) => (
        <g key={i}>
          {pair(d, 'g-steel')}
        </g>
      ))}
      {pair(WING_EDGES, 'g-trim-line')}
      {pair('M 80 104 L 32 74 M 82 100 L 48 50', 'g-fold')}
    </>
  ),
  mantle: (
    <>
      <path className="g-ash" d="M 70 84 L 130 84 L 136 150 L 124 142 L 118 160 L 108 148 L 100 162 L 92 148 L 82 160 L 76 142 L 64 150 Z" />
      <path className="g-fold" d="M 78 96 L 72 146 M 122 96 L 128 146 M 90 100 L 88 150 M 110 100 L 112 150" />
    </>
  ),
  helm: (
    <>
      {[-80, -56, -32, 32, 56, 80].map((a) => (
        <path key={a} className="g-sun" d="M 100 30 L 97 4 L 100 -2 L 103 4 Z" transform={`rotate(${a} 100 40)`} />
      ))}
    </>
  ),
  hood: <path className="g-coal" d="M 80 62 L 82 34 L 100 6 L 118 34 L 120 62 L 114 78 L 86 78 Z" />,
};

export function Avatar({ state, className = '' }: { state: AvatarState; className?: string }) {
  const on = new Set(state.cosmetics.filter((c) => c.equipped).map((c) => c.slot));
  const worn = state.cosmetics.filter((c) => c.equipped).map((c) => c.name);
  const label = `${state.rank}, level ${state.level}. ${state.aura.label}. ${worn.length ? `Wearing ${worn.join(', ')}.` : 'No gear shown.'}`;
  // The circlet sits on whatever covers the head: the hood's brow, the helm's crest, or the head itself.
  const crownY = on.has('hood') ? -8 : on.has('helm') ? -6 : 0;
  return (
    <svg className={`avatar aura-${state.aura.id} ${className}`} viewBox="0 0 200 240" role="img" aria-label={label} data-tier={state.tier} data-aura={state.aura.id} data-worn={[...on].join(' ')}>
      <defs>
        <radialGradient id="avatar-aura" cx="50%" cy="46%" r="50%">
          <stop offset="0%" style={{ stopColor: 'var(--aura)', stopOpacity: 0.5 }} />
          <stop offset="60%" style={{ stopColor: 'var(--aura)', stopOpacity: 0.16 }} />
          <stop offset="100%" style={{ stopColor: 'var(--aura)', stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      <circle className="av-aura" cx="100" cy="112" r="100" fill="url(#avatar-aura)" />
      <ellipse className="av-ground" cx="100" cy="223" rx="54" ry="7" />
      {(['circlet', 'wings', 'mantle', 'helm', 'hood'] as const).map((s) => (on.has(s) ? <g key={s} data-layer={`${s}-back`}>{BACK[s]}</g> : null))}
      <Body />
      {on.has('boots') && (
        <g data-layer="boots">
          {pair('M 79 166 L 97 166 L 96 196 L 78 196 Z', 'g-steel')}
          {pair('M 80 162 L 97 162 L 92 172 L 85 172 Z', 'g-gold')}
          {pair('M 74 196 L 97 196 L 98 214 L 98 222 L 70 222 L 70 212 Z', 'g-steel')}
          {pair('M 70 212 L 98 212', 'g-trim-line')}
          {pair('M 82 170 L 84 194', 'g-hi-line')}
        </g>
      )}
      {on.has('mantle') && (
        <g data-layer="mantle">
          <path className="g-ash" d="M 64 80 L 100 74 L 136 80 L 142 106 L 130 100 L 124 114 L 112 104 L 100 116 L 88 104 L 76 114 L 70 100 L 58 106 Z" />
          <path className="g-fold" d="M 76 86 L 72 104 M 90 84 L 88 104 M 110 84 L 112 104 M 124 86 L 128 104" />
          <path className="g-hi" d="M 66 82 L 86 78 L 74 100 Z" />
        </g>
      )}
      {on.has('shoulders') && (
        <g data-layer="shoulders">
          {pair('M 54 82 Q 64 70 86 76 L 84 86 Q 68 80 56 92 Z', 'g-steel')}
          {pair('M 50 94 Q 60 82 80 88 L 78 97 Q 64 92 52 104 Z', 'g-steel')}
          {pair('M 48 106 Q 56 95 74 100 L 72 108 Q 60 104 50 115 Z', 'g-steel')}
          {pair('M 56 92 Q 68 80 84 86 M 52 104 Q 64 92 78 97 M 50 115 Q 60 104 72 108', 'g-trim-line')}
        </g>
      )}
      {on.has('emblem') && (
        <g data-layer="emblem">
          <circle className="g-gold" cx="100" cy="88" r="10" />
          <path className="g-cut" d="M 92 84 L 108 84 L 105 88 L 102 88 L 102 92 L 106 95 L 94 95 L 98 92 L 98 88 L 95 88 Z" />
        </g>
      )}
      {on.has('gauntlets') && (
        <g data-layer="gauntlets">
          {pair('M 53 118 L 67 120 L 66 142 L 45 142 Z', 'g-steel')}
          {pair('M 45 142 L 66 142 L 65 146 L 46 146 Z', 'g-gold')}
          {pair('M 48 150 L 62 151 L 62 155 L 48 154 Z', 'g-steel')}
          {pair('M 58 122 L 54 140', 'g-hi-line')}
        </g>
      )}
      <g className="av-eyes">
        <path d="M 89 46 L 97 48 L 96 51 L 90 50 Z" />
        <path d="M 111 46 L 103 48 L 104 51 L 110 50 Z" />
      </g>
      {on.has('mask') && (
        <g data-layer="mask">
          <path className="g-mask" d="M 88 53 L 112 53 L 110 62 L 100 76 L 90 62 Z" />
          <path className="g-trim-line" d="M 100 54 L 100 74 M 88 53 L 112 53" />
        </g>
      )}
      {on.has('hood') && (
        <g data-layer="hood">
          {pair('M 80 60 L 84 32 L 100 8 L 94 26 L 89 44 L 88 66 L 84 80 L 78 76 Z', 'g-coal')}
          {pair('M 100 8 L 94 26 L 89 44 L 88 66', 'g-trim-line')}
          {pair('M 84 34 L 82 62', 'g-hi-line')}
        </g>
      )}
      {on.has('helm') && (
        <g data-layer="helm">
          <path className="g-steel" d="M 88 40 Q 88 24 100 18 Q 112 24 112 40 L 106 36 L 100 40 L 94 36 Z" />
        </g>
      )}
      {on.has('circlet') && (
        <g data-layer="circlet" transform={`translate(0 ${crownY})`}>
          <path className="g-gold" d="M 87 38 L 86 26 L 92 32 L 94 20 L 98 30 L 100 14 L 102 30 L 106 20 L 108 32 L 114 26 L 113 38 Q 100 34 87 38 Z" />
          <path className="g-star" d="M 100 26 L 101.5 30 L 105 30 L 102 32.5 L 103 36 L 100 34 L 97 36 L 98 32.5 L 95 30 L 98.5 30 Z" />
        </g>
      )}
    </svg>
  );
}
