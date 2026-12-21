import type { AvatarState, CosmeticSlot } from '../domain/game/index.ts';
import { AVATAR_ART, type AvatarArtPart } from './avatarArt.generated.ts';

// Avatar (spec §8): product-supplied original artwork (relay 025), one SVG per layer on a shared 0 0 200 240
// canvas, inlined at build time (scripts/avatar-art.mjs). Gear is art only: the base body is identical at every
// level. The app draws only the rank aura, the ground shadow and the eyes (aura-colored).

export type AvatarLayer =
  | { layer: string; slot: CosmeticSlot | null; part: AvatarArtPart }
  | { layer: 'eyes'; slot: null; part: null };

/** The relay 024 stack, back to front (after the app-drawn aura and ground shadow). */
export function avatarLayers(on: ReadonlySet<CosmeticSlot>): AvatarLayer[] {
  const all: (AvatarLayer | false)[] = [
    on.has('wings') && { layer: 'wings-back', slot: 'wings', part: 't06-steel-wings' },
    on.has('circlet') && { layer: 'circlet-back', slot: 'circlet', part: 't10-star-circlet-back' },
    on.has('mantle') && { layer: 'mantle-back', slot: 'mantle', part: 't01-ash-mantle-back' },
    on.has('hood') && { layer: 'hood-back', slot: 'hood', part: 't03-coal-veil-back' },
    { layer: 'body', slot: null, part: 'base-body' },
    on.has('boots') && { layer: 'boots', slot: 'boots', part: 't09-anvil-boots' },
    on.has('mantle') && { layer: 'mantle-collar', slot: 'mantle', part: 't01-ash-mantle-front' },
    on.has('shoulders') && { layer: 'shoulders', slot: 'shoulders', part: 't05-scale-armor' },
    on.has('emblem') && { layer: 'emblem', slot: 'emblem', part: 't04-forge-emblem' },
    on.has('gauntlets') && { layer: 'gauntlets', slot: 'gauntlets', part: 't07-iron-gauntlets' },
    { layer: 'eyes', slot: null, part: null },
    on.has('mask') && { layer: 'mask', slot: 'mask', part: 't02-cinder-mask' },
    on.has('hood') && { layer: 'hood', slot: 'hood', part: 't03-coal-veil-front' },
    on.has('helm') && { layer: 'helm', slot: 'helm', part: 't08-sunburst-helm' },
    // The crown variants carry their own positioning: on-helm when the helm is visible, on-head otherwise.
    on.has('circlet') && { layer: 'circlet', slot: 'circlet', part: on.has('helm') ? 't10-star-circlet-on-helm' : 't10-star-circlet-on-head' },
  ];
  return all.filter((l): l is AvatarLayer => l !== false);
}

export function Avatar({ state, className = '' }: { state: AvatarState; className?: string }) {
  const on = new Set(state.cosmetics.filter((c) => c.equipped).map((c) => c.slot));
  const worn = state.cosmetics.filter((c) => c.equipped).map((c) => c.name);
  const label = `${state.rank}, level ${state.level}. ${state.aura.label}. ${worn.length ? `Wearing ${worn.join(', ')}.` : 'No gear shown.'}`;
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
      {avatarLayers(on).map((l) =>
        l.part === null ? (
          <g key="eyes" className="av-eyes" data-layer="eyes">
            <rect x="89" y="46" width="8" height="3" rx="1.5" />
            <rect x="103" y="46" width="8" height="3" rx="1.5" />
          </g>
        ) : (
          // Trusted build-time content: validated against an element/attribute whitelist by scripts/avatar-art.mjs.
          <g key={l.layer} data-layer={l.layer} data-part={l.part} dangerouslySetInnerHTML={{ __html: AVATAR_ART[l.part] }} />
        ),
      )}
    </svg>
  );
}
