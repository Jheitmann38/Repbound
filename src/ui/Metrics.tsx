import { useState } from 'react';
import { useStore } from '../data/store.tsx';
import type { Measurement, MeasurementKind, MeasurementMethod, MeasurementUnit } from '../domain/types.ts';
import { KIND_ORDER, KINDS, METHOD_LABEL, NOTE_MAX, entriesNewestFirst, measurementProblems, series } from '../domain/progress/index.ts';
import { dateKey, localTimeZone, nowIso, trimNum, uid } from '../domain/util.ts';
import { Card, fmtDate, NumField, Segmented, Sheet } from './common.tsx';
import { LineChart, shortDate } from './Charts.tsx';

// Optional body measurements (spec §9). Entered by the user only; nothing here is inferred, required,
// rewarded or read by the coach, XP ledger, quests or avatar.

const fmtValue = (v: number, unit: MeasurementUnit) => (unit === '%' ? `${trimNum(v)}%` : `${trimNum(v)} ${unit}`);

export function BodyMetricsCard({ fromKey, todayKey, weeks }: { fromKey: string; todayKey: string; weeks: number }) {
  const { data } = useStore();
  const [editing, setEditing] = useState<{ kind: MeasurementKind; entry?: Measurement } | null>(null);
  const any = data.measurements.length > 0;
  return (
    <Card aria-labelledby="metrics-h">
      <h2 id="metrics-h">Body metrics <small className="muted">(optional)</small></h2>
      <p className="hint">Only if you want to track them. Nothing here changes your coach, XP, quests or avatar, and there are no reminders.</p>
      {!any && <p className="muted">No measurements yet.</p>}
      {KIND_ORDER.map((k) => (
        <MetricBlock key={k} kind={k} fromKey={fromKey} todayKey={todayKey} weeks={weeks} onAdd={() => setEditing({ kind: k })} onEdit={(entry) => setEditing({ kind: k, entry })} />
      ))}
      <MeasurementSheet key={editing?.entry?.id ?? editing?.kind ?? 'none'} state={editing} todayKey={todayKey} onClose={() => setEditing(null)} />
    </Card>
  );
}

function MetricBlock({ kind, fromKey, todayKey, weeks, onAdd, onEdit }: { kind: MeasurementKind; fromKey: string; todayKey: string; weeks: number; onAdd: () => void; onEdit: (m: Measurement) => void }) {
  const { data } = useStore();
  const [showAll, setShowAll] = useState(false);
  const info = KINDS[kind];
  const all = entriesNewestFirst(data.measurements, kind);
  const inRange = all.filter((m) => m.dateKey >= fromKey);
  const shown = showAll ? all : inRange;
  const s = series(data.measurements, kind, data.settings.unit, fromKey);
  const pts = s.points;
  const summary = pts.length
    ? `${info.label}, ${pts.length} entr${pts.length === 1 ? 'y' : 'ies'} in the last ${weeks} weeks, from ${shortDate(pts[0]!.dateKey)} to ${shortDate(pts[pts.length - 1]!.dateKey)}. First ${fmtValue(pts[0]!.value, s.unit)}, latest ${fmtValue(pts[pts.length - 1]!.value, s.unit)}, lowest ${fmtValue(Math.min(...pts.map((p) => p.value)), s.unit)}, highest ${fmtValue(Math.max(...pts.map((p) => p.value)), s.unit)}.`
    : '';
  const headId = `m-${kind}`;
  return (
    <section className="metric" aria-labelledby={headId} data-testid={`metric-${kind}`}>
      <div className="row between">
        <h3 id={headId}>{info.label}</h3>
        <button className="btn ghost sm" onClick={onAdd} aria-label={`Add ${info.label.toLowerCase()}`}>
          Add
        </button>
      </div>
      {kind !== 'body_weight' && <p className="hint">{info.note}</p>}
      {pts.length > 0 ? (
        <LineChart points={pts} fromKey={fromKey} toKey={todayKey} label={summary} unit={s.unit} />
      ) : all.length > 0 ? (
        <p className="muted">No entries in the last {weeks} weeks.</p>
      ) : null}
      {shown.length > 0 && (
        <ul className="entries" aria-label={`${info.label} entries`}>
          {shown.map((m) => (
            <li key={m.id}>
              <span>
                <strong>{fmtValue(m.value, m.unit)}</strong>
                <small>
                  {fmtDate(m.dateKey)} · {METHOD_LABEL[m.method]} · entered by you{m.note ? ` · ${m.note}` : ''}
                </small>
              </span>
              <button className="btn ghost sm" onClick={() => onEdit(m)} aria-label={`Edit ${info.label.toLowerCase()} ${fmtValue(m.value, m.unit)} on ${fmtDate(m.dateKey)}`}>
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
      {all.length > inRange.length && (
        <button className="link" onClick={() => setShowAll(!showAll)}>
          {showAll ? `Show the last ${weeks} weeks only` : `Show all ${all.length} entries`}
        </button>
      )}
    </section>
  );
}

function MeasurementSheet({ state, todayKey, onClose }: { state: { kind: MeasurementKind; entry?: Measurement } | null; todayKey: string; onClose: () => void }) {
  const { data, saveMeasurement, deleteMeasurement } = useStore();
  const entry = state?.entry;
  const kind = state?.kind ?? 'body_weight';
  const info = KINDS[kind];
  const defaultUnit: MeasurementUnit = info.units.includes('%') ? '%' : data.settings.unit;
  const [value, setValue] = useState<number | undefined>(entry?.value);
  const [unit, setUnit] = useState<MeasurementUnit>(entry?.unit ?? defaultUnit);
  const [day, setDay] = useState(entry?.dateKey ?? todayKey);
  const [method, setMethod] = useState<MeasurementMethod>(entry?.method ?? info.methods[0]!);
  const [note, setNote] = useState(entry?.note ?? '');
  const [problems, setProblems] = useState<string[]>([]);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const save = () => {
    const trimmed = note.trim();
    const input = { kind, value, unit, dateKey: day, method, ...(trimmed ? { note: trimmed } : {}) };
    const p = measurementProblems(input, todayKey);
    setProblems(p);
    if (p.length || value === undefined) return;
    const t = nowIso();
    void saveMeasurement({
      id: entry?.id ?? uid(),
      kind,
      value,
      unit,
      dateKey: day,
      timezone: entry?.timezone ?? localTimeZone(),
      method,
      source: 'manual',
      ...(trimmed ? { note: trimmed } : {}),
      createdAt: entry?.createdAt ?? t,
      updatedAt: t,
    });
    onClose();
  };

  const title = `${entry ? 'Edit' : 'Add'} ${info.label.toLowerCase()}`;
  return (
    <Sheet open={!!state} onClose={onClose} title={title}>
      {confirmRemove && entry ? (
        <div className="stack">
          <p>
            Remove {fmtValue(entry.value, entry.unit)} on {fmtDate(entry.dateKey)}? It can only be recovered from a backup you exported earlier.
          </p>
          <div className="row-btns">
            <button className="btn ghost" onClick={() => setConfirmRemove(false)}>
              Cancel
            </button>
            <button
              className="btn danger"
              onClick={() => {
                void deleteMeasurement(entry.id);
                onClose();
              }}
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <p className="hint">{info.note}</p>
          <div className="field" role="group" aria-label={`${info.label} and unit`}>
            <span>{info.label}</span>
            <span className="row gap">
              <NumField value={value} onCommit={setValue} label={`${info.label} value`} decimal className="wide-num" />
              {info.units.length > 1 ? (
                <Segmented options={info.units.map((u) => ({ id: u, label: u }))} value={unit} onChange={setUnit} label="Unit" />
              ) : (
                <span>{unit}</span>
              )}
            </span>
          </div>
          <label className="field">
            <span>Date measured</span>
            <input className="text" type="date" value={day} max={todayKey} onChange={(e) => setDay(e.target.value)} aria-label="Date measured" />
          </label>
          <label className="field">
            <span>How it was measured</span>
            <select className="text" value={method} onChange={(e) => setMethod(e.target.value as MeasurementMethod)} aria-label="How it was measured">
              {info.methods.map((m) => (
                <option key={m} value={m}>
                  {METHOD_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Note (optional)</span>
            <input className="text" type="text" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} aria-label="Note" placeholder="e.g. morning, after waking" />
          </label>
          {problems.length > 0 && (
            <ul className="form-errors" role="alert">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <button className="btn primary wide" onClick={save}>
            Save
          </button>
          {entry && (
            <button className="link danger" onClick={() => setConfirmRemove(true)}>
              Remove this entry
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

/** Today's local date key (used for the future-date check and default date). */
export const todayKeyNow = () => dateKey(new Date(), localTimeZone());
