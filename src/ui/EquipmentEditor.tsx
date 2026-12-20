import { useState } from 'react';
import type { EquipmentItem, EquipmentProfile, Unit } from '../domain/types.ts';
import { parseNumberList, trimNum, uid } from '../domain/util.ts';
import { Icon, NumField, Segmented } from './common.tsx';

const KIND_LABEL: Record<EquipmentItem['kind'], string> = {
  dumbbell_fixed: 'Fixed dumbbell pairs',
  dumbbell_adjustable: 'Adjustable dumbbells',
  bench: 'Bench',
  band: 'Resistance band',
  support: 'Stable support (stairs, step, box)',
};

export function newItem(kind: EquipmentItem['kind'], unit: Unit): EquipmentItem {
  const id = uid();
  switch (kind) {
    case 'dumbbell_fixed':
      return { id, kind, unit, weights: [] };
    case 'dumbbell_adjustable':
      return { id, kind, unit, settings: 'unsure' };
    case 'bench':
      return { id, kind, adjustable: false, inclineAvailable: false };
    case 'band':
      return { id, kind, label: '', anchorAvailable: false };
    case 'support':
      return { id, kind, label: '' };
  }
}

function ListField({ value, onCommit, label, placeholder }: { value: number[]; onCommit: (v: number[]) => void; label: string; placeholder: string }) {
  const [text, setText] = useState(value.map(trimNum).join(', '));
  return (
    <input
      className="text"
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const list = parseNumberList(text);
        setText(list.map(trimNum).join(', '));
        onCommit(list);
      }}
    />
  );
}

function ItemEditor({ item, onChange, onRemove }: { item: EquipmentItem; onChange: (i: EquipmentItem) => void; onRemove: () => void }) {
  return (
    <div className="equip-item">
      <div className="equip-item-head">
        <strong>{KIND_LABEL[item.kind]}</strong>
        <button className="icon-btn sm" onClick={onRemove} aria-label={`Remove ${KIND_LABEL[item.kind]}`}>
          <Icon name="x" size={18} />
        </button>
      </div>
      {item.kind === 'dumbbell_fixed' && (
        <label className="field">
          <span>Weights you own, per dumbbell ({item.unit})</span>
          <ListField value={item.weights} label="Fixed dumbbell weights" placeholder="e.g. 5, 10, 15" onCommit={(weights) => onChange({ ...item, weights })} />
          <Segmented label="Unit" value={item.unit} onChange={(unit) => onChange({ ...item, unit })} options={[{ id: 'lb', label: 'lb' }, { id: 'kg', label: 'kg' }]} />
        </label>
      )}
      {item.kind === 'dumbbell_adjustable' && (
        <div className="stack sm">
          <Segmented label="Unit" value={item.unit} onChange={(unit) => onChange({ ...item, unit })} options={[{ id: 'lb', label: 'lb' }, { id: 'kg', label: 'kg' }]} />
          <label className="field">
            <span>Max per dumbbell ({item.unit}, optional)</span>
            <NumField decimal label="Max per dumbbell" value={item.maxPerDumbbell} onCommit={(v) => onChange(v === undefined ? (({ maxPerDumbbell: _m, ...rest }) => rest)(item) : { ...item, maxPerDumbbell: v })} />
          </label>
          <fieldset className="field">
            <legend>Available settings</legend>
            <Segmented
              label="Do you know the exact settings?"
              value={item.settings === 'unsure' ? 'unsure' : 'known'}
              onChange={(v) => onChange({ ...item, settings: v === 'unsure' ? 'unsure' : [] })}
              options={[{ id: 'unsure', label: "I'm unsure" }, { id: 'known', label: 'Enter exact settings' }]}
            />
            {item.settings === 'unsure' ? (
              <p className="hint">Repbound won't guess increments. Check the dial or handle and enter the real settings when you can.</p>
            ) : (
              <ListField value={item.settings} label="Adjustable dumbbell settings" placeholder="Exact values from the dial" onCommit={(settings) => onChange({ ...item, settings })} />
            )}
          </fieldset>
        </div>
      )}
      {item.kind === 'bench' && (
        <div className="stack sm">
          <label className="check">
            <input type="checkbox" checked={item.adjustable} onChange={(e) => onChange({ ...item, adjustable: e.target.checked, inclineAvailable: e.target.checked ? item.inclineAvailable : false })} />
            <span>Adjustable</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={item.inclineAvailable} disabled={!item.adjustable} onChange={(e) => onChange({ ...item, inclineAvailable: e.target.checked })} />
            <span>Incline setting verified to lock securely</span>
          </label>
        </div>
      )}
      {item.kind === 'band' && (
        <div className="stack sm">
          <label className="field">
            <span>Label (color or name printed on band)</span>
            <input className="text" value={item.label} placeholder="e.g. Red, Medium" onChange={(e) => onChange({ ...item, label: e.target.value })} />
          </label>
          <label className="check">
            <input type="checkbox" checked={item.anchorAvailable} onChange={(e) => onChange({ ...item, anchorAvailable: e.target.checked })} />
            <span>I have a secure anchor for it</span>
          </label>
          <p className="hint">Band resistance is never converted to pounds unless you know it.</p>
        </div>
      )}
      {item.kind === 'support' && (
        <label className="field">
          <span>Description</span>
          <input className="text" value={item.label} placeholder="e.g. Stairs, sturdy step" onChange={(e) => onChange({ ...item, label: e.target.value })} />
        </label>
      )}
    </div>
  );
}

export function EquipmentEditor({ profile, unit, onChange }: { profile: EquipmentProfile; unit: Unit; onChange: (p: EquipmentProfile) => void }) {
  const update = (items: EquipmentItem[]) => onChange({ ...profile, items });
  return (
    <div className="stack">
      {profile.items.length === 0 && <p className="hint">No equipment yet. Bodyweight exercises are still available.</p>}
      {profile.items.map((it) => (
        <ItemEditor
          key={it.id}
          item={it}
          onChange={(next) => update(profile.items.map((x) => (x.id === it.id ? next : x)))}
          onRemove={() => update(profile.items.filter((x) => x.id !== it.id))}
        />
      ))}
      <div className="add-grid" role="group" aria-label="Add equipment">
        {(Object.keys(KIND_LABEL) as EquipmentItem['kind'][]).map((k) => (
          <button key={k} className="btn ghost sm" onClick={() => update([...profile.items, newItem(k, unit)])}>
            <Icon name="plus" size={16} /> {KIND_LABEL[k]}
          </button>
        ))}
      </div>
    </div>
  );
}
