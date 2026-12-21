// Small original SVG charts for the Progress dashboard. Each chart is a picture with a one-sentence
// summary as its accessible name; the full data is always available as text next to it (the raw entry
// list or a week-by-week list), so nothing is chart-only. No animation, no external libraries.

import { daysBetween } from '../domain/coach/schedule.ts';
import { trimNum } from '../domain/util.ts';
import type { WeekRow } from '../domain/progress/index.ts';

const W = 320;
const H = 132;
const PAD = { l: 8, r: 8, t: 12, b: 12 };

export interface LinePoint {
  id: string;
  dateKey: string;
  value: number;
}

/** Raw points on a date axis from `fromKey` to `toKey`. Points are never smoothed, averaged or filled in. */
export function LineChart({ points, fromKey, toKey, label, unit }: { points: LinePoint[]; fromKey: string; toKey: string; label: string; unit: string }) {
  const span = Math.max(1, daysBetween(fromKey, toKey));
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi - lo < 1) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * 0.12;
  lo -= pad;
  hi += pad;
  const x = (k: string) => PAD.l + 4 + (Math.min(span, Math.max(0, daysBetween(fromKey, k))) / span) * (W - PAD.l - PAD.r - 8);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.dateKey).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="line-chart">
        <line x1={PAD.l} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="grid" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(min)} y2={y(min)} className="grid" />
        {points.length > 1 && <path d={d} className="line" />}
        {points.map((p) => (
          <circle key={p.id} cx={x(p.dateKey)} cy={y(p.value)} r={3.5} className="dot" />
        ))}
      </svg>
      <figcaption className="chart-axis" aria-hidden="true">
        <span>
          {shortDate(fromKey)} → {shortDate(toKey)}
        </span>
        <span>
          {min === max ? trimNum(min) : `${trimNum(min)}–${trimNum(max)}`}
          {unit === '%' ? '%' : ` ${unit}`}
        </span>
      </figcaption>
    </figure>
  );
}

/** Training days per week (0–7), with the weekly target that applied each week as a dashed tick. */
export function WeekBars({ weeks, label }: { weeks: WeekRow[]; label: string }) {
  const n = weeks.length;
  const slot = (W - PAD.l - PAD.r) / n;
  const bw = Math.max(3, slot * 0.62);
  const top = Math.max(4, ...weeks.map((w) => Math.max(w.trainingDays, w.target?.min ?? 0)));
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="bar-chart">
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="grid" />
        {weeks.map((w, i) => {
          const cx = PAD.l + slot * i + slot / 2;
          return (
            <g key={w.weekKey}>
              {w.trainingDays > 0 && <rect x={cx - bw / 2} y={y(w.trainingDays)} width={bw} height={y(0) - y(w.trainingDays)} rx={Math.min(3, bw / 3)} className="bar" />}
              {w.target && <line x1={cx - slot / 2 + 1} x2={cx + slot / 2 - 1} y1={y(w.target.min)} y2={y(w.target.min)} className="target" />}
            </g>
          );
        })}
      </svg>
      <figcaption className="chart-axis" aria-hidden="true">
        <span>Week of {shortDate(weeks[0]!.weekKey)}</span>
        <span>This week</span>
      </figcaption>
    </figure>
  );
}

export function shortDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
