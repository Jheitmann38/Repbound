import type { ReactNode } from 'react';
import type { AvatarState, CosmeticSlot } from '../domain/game/index.ts';

// Original, symbolic avatar (spec §8): a flat stylized figure with layered gear. Gear is art only: the figure's
// body never changes shape or size with progress. Scalable SVG; colors come from CSS so both themes work.

const mirror = (d: string) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x: string, y: string) => `${200 - Number(x)} ${y}`);
const pair = (d: string, cls: string): ReactNode => (
  <>
    <path className={cls} d={d} />
    <path className={cls} d={mirror(d)} />
  </>
);

// Layers drawn behind the body.
const BACK: Partial<Record<CosmeticSlot, ReactNode>> = {
  wings: pair('M 80 92 L 18 58 L 30 90 L 12 106 L 40 116 L 24 138 L 82 122 Z', 'g-steel'),
  circlet: <path className="g-royal" d="M 74 80 L 126 80 L 138 204 L 114 190 L 100 210 L 86 190 L 62 204 Z" />,
  mantle: <path className="g-ash" d="M 68 78 L 132 78 L 144 130 L 120 120 L 100 134 L 80 120 L 56 130 Z" />,
  hood: <path className="g-coal" d="M 72 66 L 100 12 L 128 66 L 124 86 L 76 86 Z" />,
};

function Body() {
  return (
    <g className="av-body">
      <path d="M 70 80 L 60 82 L 50 148 L 62 150 Z" />
      <path d={mirror('M 70 80 L 60 82 L 50 148 L 62 150 Z')} />
      <circle cx="56" cy="155" r="6" />
      <circle cx="144" cy="155" r="6" />
      <path d="M 82 148 L 98 148 L 97 214 L 84 214 Z" />
      <path d="M 102 148 L 118 148 L 116 214 L 103 214 Z" />
      <path d="M 70 78 L 130 78 L 120 152 L 80 152 Z" />
      <rect x="93" y="66" width="14" height="14" rx="3" />
      <circle cx="100" cy="52" r="20" />
    </g>
  );
}

export function Avatar({ state, className = '' }: { state: AvatarState; className?: string }) {
  const on = new Set(state.cosmetics.filter((c) => c.equipped).map((c) => c.slot));
  const worn = state.cosmetics.filter((c) => c.equipped).map((c) => c.name);
  const label = `${state.rank}, level ${state.level}. ${state.aura.label}. ${worn.length ? `Wearing ${worn.join(', ')}.` : 'No gear shown.'}`;
  const crownLift = on.has('helm') ? -12 : 0;
  return (
    <svg className={`avatar aura-${state.aura.id} ${className}`} viewBox="0 0 200 240" role="img" aria-label={label} data-tier={state.tier} data-aura={state.aura.id} data-worn={[...on].join(' ')}>
      <defs>
        <radialGradient id="avatar-aura" cx="50%" cy="48%" r="50%">
          <stop offset="0%" style={{ stopColor: 'var(--aura)', stopOpacity: 0.55 }} />
          <stop offset="60%" style={{ stopColor: 'var(--aura)', stopOpacity: 0.18 }} />
          <stop offset="100%" style={{ stopColor: 'var(--aura)', stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      <circle className="av-aura" cx="100" cy="118" r="98" fill="url(#avatar-aura)" />
      <ellipse className="av-ground" cx="100" cy="222" rx="46" ry="7" />
      {(['wings', 'circlet', 'mantle', 'hood'] as const).map((s) => (on.has(s) ? <g key={s} data-layer={`${s}-back`}>{BACK[s]}</g> : null))}
      <Body />
      {on.has('boots') && (
        <g data-layer="boots">
          <path className="g-iron" d="M 79 182 L 100 182 L 100 214 L 79 214 Z" />
          <path className="g-iron" d="M 100 182 L 121 182 L 121 214 L 100 214 Z" />
          <path className="g-iron-dark" d="M 74 210 L 101 210 L 101 220 L 74 220 Z" />
          <path className="g-iron-dark" d="M 99 210 L 126 210 L 126 220 L 99 220 Z" />
        </g>
      )}
      {on.has('mantle') && <path data-layer="mantle-collar" className="g-ash" d="M 70 78 L 86 98 L 100 84 L 114 98 L 130 78 Z" />}
      {on.has('shoulders') && (
        <g data-layer="shoulders">
          {pair('M 56 76 L 82 70 L 82 82 L 54 87 Z', 'g-steel')}
          {pair('M 54 89 L 79 85 L 77 96 L 52 99 Z', 'g-steel')}
          {pair('M 52 101 L 75 98 L 73 108 L 51 110 Z', 'g-steel')}
        </g>
      )}
      {on.has('emblem') && (
        <g data-layer="emblem">
          <circle className="g-gold" cx="100" cy="104" r="11" />
          <path className="g-cut" d="M 92 99 L 108 99 L 105 103 L 102 103 L 102 107 L 106 110 L 94 110 L 98 107 L 98 103 L 95 103 Z" />
        </g>
      )}
      {on.has('gauntlets') && <g data-layer="gauntlets">{pair('M 51 126 L 63 126 L 69 148 L 45 148 Z', 'g-iron')}</g>}
      <g className="av-eyes">
        <rect x="88" y="47" width="8" height="4" rx="2" />
        <rect x="104" y="47" width="8" height="4" rx="2" />
      </g>
      {on.has('mask') && <path data-layer="mask" className="g-cinder" d="M 82 55 L 118 55 L 116 64 L 100 80 L 84 64 Z" />}
      {on.has('hood') && <g data-layer="hood">{pair('M 76 44 L 98 16 L 86 48 L 84 78 L 76 80 Z', 'g-coal')}</g>}
      {on.has('helm') && (
        <g data-layer="helm">
          {[-60, -30, 0, 30, 60].map((a) => (
            <path key={a} className="g-sun" d="M 100 30 L 95 4 L 105 4 Z" transform={`rotate(${a} 100 34)`} />
          ))}
          <path className="g-steel" d="M 78 45 Q 78 25 100 25 Q 122 25 122 45 L 112 41 L 88 41 Z" />
        </g>
      )}
      {on.has('circlet') && (
        <g data-layer="circlet" transform={`translate(0 ${crownLift})`}>
          <path className="g-gold" d="M 80 32 L 80 14 L 86 24 L 91 10 L 96 24 L 100 8 L 104 24 L 109 10 L 114 24 L 120 14 L 120 32 Z" />
        </g>
      )}
    </svg>
  );
}
