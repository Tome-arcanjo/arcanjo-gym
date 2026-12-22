import type { PrevEntry, SessionEntry, SetLog } from '../db';
import { clampField, LIMITS } from '../backup';
import {
  cardioDelta,
  doneSets,
  excessOf,
  fmtCardio,
  fmtCardioDelta,
  fmtDone,
  fmtExcess,
  fmtLoad,
} from '../progress';
import { fmtKg, fmtNum, formatDateBR, volumeOf } from '../utils';
import { DeltaBadge } from './DeltaBadge';

interface Props {
  entries: SessionEntry[];
  prevMap?: Map<number, PrevEntry>;
  onChange: (entries: SessionEntry[]) => void;
}

/** Valor numérico de um input; vazio vira 0. */
const num = (v: string) => (v.trim() === '' ? 0 : Number(v.replace(',', '.')) || 0);

/**
 * Treino efetuado: cada exercício com suas séries (kg + reps), uma por linha.
 * Série com reps vazias = ainda não feita (não conta no volume).
 */
export function SetLogger({ entries, prevMap, onChange }: Props) {
  const update = (idx: number, patch: Partial<SessionEntry>) =>
    onChange(entries.map((e, i) => (i === idx ? { ...e, ...patch } : e)));

  return (
    <ol className="ex-log-list">
      {entries.map((e, idx) => {
        const prev = prevMap?.get(e.exerciseId) ?? null;
        return (
          <li key={`${e.exerciseId}-${idx}`} className="ex-log">
            <header className="ex-log-header">
              <div className="ex-log-title">
                <strong>{e.exerciseName}</strong>
                {e.cardio && <span className="badge badge-cardio">cardio</span>}
              </div>
              <div className="ex-log-meta muted small">
                {!e.cardio && <span>Planejado: {fmtLoad(e)}</span>}
                <span>{prev ? `Anterior (${formatDateBR(prev.date)}): ${fmtDone(prev)}` : 'Primeira vez no ano'}</span>
              </div>
            </header>

            {e.cardio ? (
              <CardioRow entry={e} prev={prev} onChange={(patch) => update(idx, patch)} />
            ) : (
              <SetRows entry={e} prev={prev} onChange={(setLogs) => update(idx, { setLogs })} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function SetRows({
  entry,
  prev,
  onChange,
}: {
  entry: SessionEntry;
  prev: PrevEntry | null;
  onChange: (setLogs: SetLog[]) => void;
}) {
  const sets = entry.setLogs ?? [];
  const setAt = (i: number, patch: Partial<SetLog>) => onChange(sets.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const done = doneSets(entry);
  const pending = sets.some((s) => s.reps === 0);
  const x = excessOf(entry, prev);

  return (
    <>
      <div className="set-table" role="table" aria-label={`Séries de ${entry.exerciseName}`}>
        <div className="set-row set-head" role="row">
          <span role="columnheader">Série</span>
          <span role="columnheader">kg</span>
          <span role="columnheader">Reps</span>
          <span role="columnheader" className="num">
            Volume
          </span>
          <span role="columnheader">
            <span className="sr-only">Remover</span>
          </span>
        </div>
        {sets.map((s, i) => (
          <div key={i} className={`set-row${s.reps > 0 ? ' is-done' : ''}`} role="row">
            <span className="set-index" role="cell">
              {i + 1}
            </span>
            <span role="cell">
              <input
                className="input input-num"
                type="number"
                min={0}
                step={0.5}
                inputMode="decimal"
                aria-label={`Carga da série ${i + 1} de ${entry.exerciseName}`}
                value={s.weight || ''}
                placeholder={fmtNum(entry.weight)}
                onChange={(ev) => setAt(i, { weight: clampField('weight', num(ev.target.value)) })}
              />
            </span>
            <span role="cell">
              <input
                className="input input-num"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                aria-label={`Repetições da série ${i + 1} de ${entry.exerciseName}`}
                value={s.reps || ''}
                placeholder={String(entry.reps)}
                onChange={(ev) => setAt(i, { reps: clampField('reps', num(ev.target.value)) })}
              />
            </span>
            <span className="num muted small" role="cell">
              {s.reps > 0 ? fmtNum(s.reps * s.weight) : '—'}
            </span>
            <span role="cell">
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-label={`Remover série ${i + 1}`}
                onClick={() => onChange(sets.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </span>
          </div>
        ))}
      </div>

      <footer className="ex-log-footer">
        <div className="toolbar">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={sets.length >= LIMITS.setsPerExercise}
            title={sets.length >= LIMITS.setsPerExercise ? `Máximo de ${LIMITS.setsPerExercise} séries` : undefined}
            onClick={() => onChange([...sets, { weight: sets[sets.length - 1]?.weight ?? entry.weight, reps: 0 }])}
          >
            + Série
          </button>
          {pending && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="Preenche as séries vazias com as repetições planejadas"
              onClick={() => onChange(sets.map((s) => (s.reps === 0 ? { weight: s.weight || entry.weight, reps: entry.reps } : s)))}
            >
              Preencher como planejado
            </button>
          )}
        </div>
        <div className="ex-log-summary">
          <span className="small">
            <span className="muted">
              {done.length}/{sets.length} séries ·{' '}
            </span>
            <strong>{fmtKg(volumeOf([entry]))}</strong>
          </span>
          {prev && done.length > 0 && (
            <span className="ex-log-excess">
              <DeltaBadge d={{ abs: x.dVolume, pct: null }} unit=" kg" />
              <span className="muted small">{fmtExcess(x)}</span>
            </span>
          )}
        </div>
      </footer>
    </>
  );
}

function CardioRow({
  entry,
  prev,
  onChange,
}: {
  entry: SessionEntry;
  prev: PrevEntry | null;
  onChange: (patch: Partial<SessionEntry>) => void;
}) {
  const cd = cardioDelta(entry, prev);
  return (
    <div className="ex-log-footer">
      <div className="item-fields">
        <label className="mini-field">
          <span>min</span>
          <input
            className="input input-num"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            aria-label={`Minutos de ${entry.exerciseName}`}
            value={entry.minutes || ''}
            onChange={(ev) => onChange({ minutes: clampField('minutes', num(ev.target.value)) })}
          />
        </label>
        <label className="mini-field">
          <span>km</span>
          <input
            className="input input-num"
            type="number"
            min={0}
            step={0.1}
            inputMode="decimal"
            aria-label={`Distância em km de ${entry.exerciseName}`}
            value={entry.distance || ''}
            onChange={(ev) => onChange({ distance: clampField('distance', num(ev.target.value)) })}
          />
        </label>
      </div>
      <div className="ex-log-summary">
        <strong className="small">{fmtCardio(entry)}</strong>
        {cd && (
          <span className="ex-log-excess">
            <DeltaBadge d={{ abs: cd.dMinutes, pct: null }} unit=" min" />
            <span className="muted small">{fmtCardioDelta(cd)}</span>
          </span>
        )}
      </div>
    </div>
  );
}
