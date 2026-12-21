import type { AppData, EquipmentProfile, Profile, Settings } from './types.ts';
import { nowIso, uid } from './util.ts';

export function defaultProfile(): Profile {
  const t = nowIso();
  return {
    id: 'profile',
    createdAt: t,
    updatedAt: t,
    onboarding: { status: 'not_started', step: 0 },
    experience: 'unknown',
    goals: [],
    priorityGroups: [],
    restrictions: [],
  };
}

export function defaultSettings(): Settings {
  return { id: 'settings', unit: 'lb', theme: 'dark', reduceMotion: false, defaultRestSec: 90 };
}

export function emptyEquipmentProfile(name = 'Home', location: EquipmentProfile['location'] = 'home'): EquipmentProfile {
  const t = nowIso();
  return { id: uid(), name, location, active: true, items: [], createdAt: t, updatedAt: t };
}

export function emptyAppData(): AppData {
  return { profile: defaultProfile(), settings: defaultSettings(), equipment: [], sessions: [], measurements: [] };
}
