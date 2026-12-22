import { useMemo, useState } from 'react';
import type { Session } from '../db';
import { doneSummary, fmtExcess, fmtSets, sortSessions, type EntryGain } from '../progress';
import { fmtKg, fmtNum, formatDateBR, parseISODate } from '../utils';
import { DeltaBadge } from './DeltaBadge';
import { Modal } from './Modal';

interface Props {
  exerciseId: number | null;
  name: string;
  year: number;
  sessions: Session[]; // registros do ano
  gains: Map<number, EntryGain[]>;
  onClose: () => void;
}

interface Point {
  date: string;
  maxWeight: number;
  volume: number;
  reps: number;
  sets: string;
  gain: EntryGain;
}

type Metric = 'maxWeight' | 'volume';
const METRICS: { id: Metric; label: string }[] = [
  { id: 'maxWeight', label: 'Carga máxima' },
  { id: 'volume', label: 'Volume' },
];

/** Progressão de um exercício ao longo do ano: gráfico + histórico série a série. */
export function ExerciseHistory({ exerciseId, name, year, sessions, gains, onClose }: Props) {
  const [metric, setMetric] = useState<Metric>('maxWeight');

  const points = useMemo<Point[]>(() => {
    if (exerciseId === null) return [];
    const out: Point[] = [];
    for (const s of [...sessions].sort(sortSessions)) {
      if (s.finished === false) continue;
      for (const g of gains.get(s.id!) ?? []) {
        if (g.entry.exerciseId !== exerciseId || g.entry.cardio) continue;
        const sum = doneSummary(g.entry);
        if (!sum.sets) continue;
        out.push({ date: s.date, maxWeight: sum.weight, volume: sum.volume, reps: sum.reps, sets: fmtSets(g.entry), gain: g });
      }
    }
    return out;
  }, [exerciseId, sessions, gains]);

  const first = points[0];
  const last = points[points.length - 1];

  return (
    <Modal open={exerciseId !== null} onClose={onClose} wide title={`${name} · ${year}`}>
      {points.length === 0 ? (
        <p className="muted">Nenhuma série registrada neste ano.</p>
      ) : (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-label">Carga máxima</span>
              <span className="stat-value">
                {fmtNum(last.maxWeight)}
                <span className="stat-of"> kg</span>
              </span>
              <DeltaBadge d={{ abs: last.maxWeight - first.maxWeight, pct: null }} unit=" kg no ano" />
            </div>
            <div className="stat">
              <span className="stat-label">Volume da última sessão</span>
              <span className="stat-value">{fmtKg(last.volume)}</span>
              <DeltaBadge
                d={{
                  abs: last.volume - first.volume,
                  pct: first.volume > 0 ? ((last.volume - first.volume) / first.volume) * 100 : null,
                }}
                unit=" kg no ano"
              />
            </div>
            <div className="stat">
              <span className="stat-label">Sessões no ano</span>
              <span className="stat-value">{points.length}</span>
              <span className="muted small">desde {formatDateBR(first.date)}</span>
            </div>
          </div>

          <div className="segmented" role="tablist" aria-label="Métrica do gráfico">
            {METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={metric === m.id}
                className="segmented-btn"
                onClick={() => setMetric(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          <LineChart points={points} metric={metric} />

          <div className="table-wrap card card-flush">
            <table className="table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Séries (kg × reps)</th>
                  <th className="num">Carga máx.</th>
                  <th className="num">Volume</th>
                  <th className="num">Excedente</th>
                </tr>
              </thead>
              <tbody>
                {[...points].reverse().map((p, i) => (
                  <tr key={i}>
                    <td className="nowrap">{formatDateBR(p.date)}</td>
                    <td className="mono">{p.sets}</td>
                    <td className="num">{fmtNum(p.maxWeight)} kg</td>
                    <td className="num">{fmtKg(p.volume)}</td>
                    <td className="num">
                      {p.gain.prev ? (
                        <span className="excess-inline">
                          <DeltaBadge d={{ abs: p.gain.dVolume, pct: null }} unit=" kg" />
                          <span className="muted small">{fmtExcess(p.gain)}</span>
                        </span>
                      ) : (
                        <span className="muted small">1ª do ano</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}

/** Gráfico de linha simples (uma série, um eixo), com leitura ao passar o mouse/tocar. */
function LineChart({ points, metric }: { points: Point[]; metric: Metric }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 240;
  const pad = { l: 48, r: 16, t: 16, b: 28 };

  const values = points.map((p) => p[metric]);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min = Math.max(0, min - span * 0.15);
  max = max + span * 0.15;

  const t0 = parseISODate(points[0].date).getTime();
  const t1 = parseISODate(points[points.length - 1].date).getTime();
  const x = (date: string) =>
    t1 === t0 ? (pad.l + W - pad.r) / 2 : pad.l + ((parseISODate(date).getTime() - t0) / (t1 - t0)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const ticks = [0, 1, 2, 3].map((i) => min + ((max - min) * i) / 3);
  const unit = metric === 'maxWeight' ? ' kg' : ' kg';
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)},${y(p[metric])}`).join(' ');
  const h = hover !== null ? points[hover] : points[points.length - 1];

  return (
    <figure className="chart card">
      <figcaption className="chart-readout" aria-live="polite">
        <strong>
          {fmtNum(h[metric])}
          {unit}
        </strong>
        <span className="muted small">
          {formatDateBR(h.date)} · {h.sets}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Progressão ao longo do ano" onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={pad.l - 8} y={y(t)} className="chart-tick" textAnchor="end" dominantBaseline="middle">
              {fmtNum(Math.round(t))}
            </text>
          </g>
        ))}
        <text x={pad.l} y={H - 6} className="chart-tick">
          {formatDateBR(points[0].date)}
        </text>
        <text x={W - pad.r} y={H - 6} className="chart-tick" textAnchor="end">
          {formatDateBR(points[points.length - 1].date)}
        </text>
        {hover !== null && (
          <line x1={x(h.date)} x2={x(h.date)} y1={pad.t} y2={H - pad.b} className="chart-crosshair" />
        )}
        <path d={path} className="chart-line" />
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={x(p.date)} cy={y(p[metric])} r={hover === i ? 6 : 4} className="chart-dot" />
            <circle
              cx={x(p.date)}
              cy={y(p[metric])}
              r={14}
              className="chart-hit"
              onMouseEnter={() => setHover(i)}
              onTouchStart={() => setHover(i)}
            >
              <title>{`${formatDateBR(p.date)}: ${fmtNum(p[metric])} kg`}</title>
            </circle>
          </g>
        ))}
      </svg>
    </figure>
  );
}
