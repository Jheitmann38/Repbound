// Types for scripts/avatar-art.mjs (used by tests/unit/avatar-art.test.ts).
export const ART_DIR: string;
export const GENERATED: string;
export const ART_PARTS: string[];
export function validateSvg(name: string, src: string): string;
export function loadArt(): Record<string, string>;
export function renderModule(art: Record<string, string>): string;
