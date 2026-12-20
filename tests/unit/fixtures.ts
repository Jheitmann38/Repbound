// Fictional fixture data only. No real people, measurements or history.
import type { AppData, EquipmentProfile } from '../../src/domain/types.ts';
import { emptyAppData } from '../../src/domain/defaults.ts';

export function homeKit(): EquipmentProfile {
  return {
    id: 'eq-home',
    name: 'Test Home',
    location: 'home',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    items: [
      { id: 'i1', kind: 'dumbbell_fixed', unit: 'lb', weights: [5, 8, 12] },
      { id: 'i2', kind: 'dumbbell_adjustable', unit: 'lb', settings: 'unsure', maxPerDumbbell: 40 },
      { id: 'i3', kind: 'bench', adjustable: true, inclineAvailable: true },
      { id: 'i4', kind: 'band', label: 'Green', anchorAvailable: false },
    ],
  };
}

export function sampleData(): AppData {
  const d = emptyAppData();
  d.equipment = [homeKit()];
  return d;
}
