import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { yearSessions, type Session, type SessionEntry } from '../db';
import { MonthNav, shiftYM, useMonth } from '../components/MonthNav';
import { DeltaBadge } from '../components/DeltaBadge';
import { SessionEditor } from '../components/SessionEditor';
import { StagnationAlert } from '../components/StagnationAlert';
import { ExerciseHistory } from '../components/ExerciseHistory';
import {
  addExcess,
  cardioTotals,
  computeGains,
  findStagnant,
  fmtCardio,
  fmtExcess,
  fmtDone,
  sessionGain,
  sortSessions,
  ZERO,
  type EntryGain,
  type Excess,
} from '../progress';
import { delta, fmtKg, fmtNum, formatDateBR, monthPrefix, MONTHS, volumeOf } from '../utils';

interface ExerciseStat {
  name: string;
  count: number;
  last: SessionEntry;
  excess: Excess; // soma dos excedentes no mês
  volume: number;
}

interface CardioStat {
  name: string;
  count: number;
  minutes: number;
  distance: number;
  last: SessionEntry;
}

interface WorkoutStat {
  name: string;
  count: number;
  volume: number;
  gain: number;
  lifting: boolean; // tem musculação (não é só cardio)
}

const hasLifting = (s: Session) => s.entries.some((e) => !e.cardio);

function periodStats(sessions: Session[], gains: Map<number, EntryGain[]>) {
  const exercises = new Map<number, ExerciseStat>();
  const cardio = new Map<number, CardioStat>();
  const workouts = new Map<number, WorkoutStat>();
  let volume = 0;
  let gain = 0;

  for (const s of sessions) {
    const sg = gains.get(s.id!) ?? [];
    const sv = volumeOf(s.entries);
    const sGain = sessionGain(sg);
    volume += sv;
    gain += sGain;

    const w = workouts.get(s.workoutId) ?? { name: s.workoutName, count: 0, volume: 0, gain: 0, lifting: false };
    w.count++;
    w.lifting ||= hasLifting(s);
    w.volume += sv;
    w.gain += sGain;
    workouts.set(s.workoutId, w);

    for (const g of sg) {
      const id = g.entry.exerciseId;
      if (g.entry.cardio) {
        const c = cardio.get(id) ?? { name: g.entry.exerciseName, count: 0, minutes: 0, distance: 0, last: g.entry };
        c.count++;
        c.minutes += g.entry.minutes ?? 0;
        c.distance += g.entry.distance ?? 0;
        c.last = g.entry;
        cardio.set(id, c);
        continue;
      }
      const e = exercises.get(id) ?? { name: g.entry.exerciseName, count: 0, last: g.entry, excess: ZERO, volume: 0 };
      e.count++;
      e.last = g.entry;
      e.excess = addExcess(e.excess, g);
      e.volume += volumeOf([g.entry]);
      exercises.set(id, e);
    }
  }
  return { volume, gain, exercises, cardio, workouts, count: sessions.length, cardioTotals: cardioTotals(sessions) };
}

const TABS = [
  { id: 'resumo', label: 'Resumo' },
  { id: 'exercicios', label: 'Exercícios' },
  { id: 'registros', label: 'Registros' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const signClass = (n: number) => (n > 0 ? 'is-pos' : n < 0 ? 'is-neg' : '');
const signed = (n: number) => `${n > 0 ? '+' : ''}${fmtKg(n)}`;

export function Report() {
  const { ym, shift } = useMonth();
  const [tab, setTab] = useState<Tab>('resumo');
  const [editing, setEditing] = useState<Session | null>(null);
  const [history, setHistory] = useState<{ id: number; name: string } | null>(null);
  const prevYm = shiftYM(ym, -1);
  const prefix = monthPrefix(ym.y, ym.m);
  const prevPrefix = monthPrefix(prevYm.y, prevYm.m);

  // escopo anual: só registros do ano atual
  const all = useLiveQuery(() => yearSessions(ym.y), [ym.y]);
  const hasPrev = prevYm.y === ym.y; // em janeiro não compara com o ano anterior

  const r = useMemo(() => {
    const list = [...(all ?? [])].sort(sortSessions);
    const gains = computeGains(list);
    const monthList = list.filter((s) => s.date.startsWith(prefix));
    const cur = periodStats(monthList, gains);
    const prev = periodStats(hasPrev ? list.filter((s) => s.date.startsWith(prevPrefix)) : [], gains);
    const year = periodStats(list, gains);
    const progressed = [...cur.exercises.values()].filter((e) => e.excess.dVolume > 0).length;
    const stagnant = [...findStagnant(list).values()];
    // exercícios estagnados em algum treino → nomes dos treinos (para a marca na tabela)
    const stagnantByExercise = new Map<number, string[]>();
    for (const x of stagnant) stagnantByExercise.set(x.exerciseId, [...(stagnantByExercise.get(x.exerciseId) ?? []), x.workoutName]);
    return { list, gains, monthList, cur, prev, year, progressed, stagnant, stagnantByExercise };
  }, [all, prefix, prevPrefix, hasPrev]);

  if (!all) return null;

  const { cur, prev, year } = r;
  const monthName = MONTHS[ym.m].toLowerCase();
  const prevName = hasPrev ? MONTHS[prevYm.m].toLowerCase() : 'mês anterior';
  // percentual do ganho sobre o volume "base" (volume do mês sem o excedente)
  const gainPct = cur.volume - cur.gain > 0 ? (cur.gain / (cur.volume - cur.gain)) * 100 : null;

  return (
    <div className="stack">
      <header className="page-header">
        <h1>Relatório</h1>
        <MonthNav ym={ym} onShift={shift} />
      </header>

      <div className="segmented" role="tablist" aria-label="Seções do relatório">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className="segmented-btn"
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'registros' && <span className="segmented-count">{cur.count}</span>}
          </button>
        ))}
      </div>

      {tab === 'resumo' && (
        <div className="stack" role="tabpanel">
          <section className="card hero">
            <span className="stat-label">Volume ganho em {monthName}</span>
            <span className={`hero-value ${signClass(cur.gain)}`}>{signed(cur.gain)}</span>
            <span className="hero-sub">
              {cur.count === 0 ? (
                'Sem treinos registrados neste mês.'
              ) : (
                <>
                  Soma do que você fez a mais em séries, reps e carga, comparando cada exercício com a sessão anterior
                  {gainPct !== null && (
                    <>
                      {' '}
                      (<DeltaBadge d={{ abs: cur.gain, pct: gainPct }} showAbs={false} />)
                    </>
                  )}
                  .
                </>
              )}
            </span>
            {prev.count > 0 && (
              <span className="hero-sub">
                Em {prevName}: {signed(prev.gain)}
              </span>
            )}
          </section>

          <section className="stats stats-4">
            <div className="stat">
              <span className="stat-label">Treinos no mês</span>
              <span className="stat-value">{cur.count}</span>
              {hasPrev && <DeltaBadge d={delta(cur.count, prev.count)} />}
            </div>
            <div className="stat">
              <span className="stat-label">Volume total</span>
              <span className="stat-value">{fmtKg(cur.volume)}</span>
              {hasPrev && <DeltaBadge d={delta(cur.volume, prev.volume)} unit=" kg" />}
            </div>
            <div className="stat">
              <span className="stat-label">Exercícios que progrediram</span>
              <span className="stat-value">
                {r.progressed}
                <span className="stat-of"> / {cur.exercises.size}</span>
              </span>
              <span className="muted small">com excedente positivo</span>
            </div>
            <div className="stat">
              <span className="stat-label">Cardio no mês</span>
              <span className="stat-value">
                {fmtNum(cur.cardioTotals.minutes)}
                <span className="stat-of"> min</span>
              </span>
              <span className="muted small">
                {cur.cardioTotals.sessions} sessão(ões)
                {cur.cardioTotals.distance > 0 && ` · ${fmtNum(cur.cardioTotals.distance)} km`}
              </span>
            </div>
          </section>

          <section className="stack-sm">
            <h2>Ano de {ym.y}</h2>
            <div className="stats stats-4">
              <div className="stat">
                <span className="stat-label">Treinos no ano</span>
                <span className="stat-value">{year.count}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Volume total no ano</span>
                <span className="stat-value">{fmtKg(year.volume)}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Volume ganho no ano</span>
                <span className={`stat-value ${signClass(year.gain)}`}>{signed(year.gain)}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Cardio no ano</span>
                <span className="stat-value">
                  {fmtNum(year.cardioTotals.minutes)}
                  <span className="stat-of"> min</span>
                </span>
                {year.cardioTotals.distance > 0 && (
                  <span className="muted small">{fmtNum(year.cardioTotals.distance)} km</span>
                )}
              </div>
            </div>
          </section>

          <p className="muted small">
            Volume = soma de repetições × carga de cada série efetuada. Excedente = volume da sessão − volume da sessão anterior do mesmo
            exercício. Cardio não entra no volume. Os registros são anuais: em 1º de janeiro tudo recomeça do zero.
          </p>
        </div>
      )}

      {tab === 'exercicios' && (
        <div className="stack" role="tabpanel">
          <StagnationAlert items={r.stagnant} />

          <section className="stack-sm">
            <div className="row-between">
              <h2>Excedente por exercício</h2>
              <span className="muted small">Clique num exercício para ver a progressão no ano</span>
            </div>
            {cur.exercises.size === 0 ? (
              <p className="muted">Sem exercícios de musculação neste mês.</p>
            ) : (
              <div className="table-wrap card card-flush">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Exercício</th>
                      <th className="num">Sessões</th>
                      <th className="num">Atual</th>
                      <th className="num">Excedente no mês</th>
                      <th className="num">Volume ganho</th>
                      <th className="num">Volume no mês</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...cur.exercises.entries()]
                      .sort((a, b) => b[1].excess.dVolume - a[1].excess.dVolume)
                      .map(([id, e]) => (
                        <tr key={id}>
                          <td>
                            <button
                              type="button"
                              className="link-btn"
                              title="Ver a progressão no ano"
                              onClick={() => setHistory({ id, name: e.name })}
                            >
                              {e.name}
                            </button>
                            {r.stagnantByExercise.has(id) && (
                              <span
                                className="badge badge-warn"
                                title={`Sem progressão nas 2 últimas sessões de: ${r.stagnantByExercise.get(id)!.join(', ')}`}
                              >
                                ⚠ estagnado
                              </span>
                            )}
                          </td>
                          <td className="num">{e.count}</td>
                          <td className="num mono">{fmtDone(e.last)}</td>
                          <td className="num muted">{fmtExcess(e.excess)}</td>
                          <td className="num">
                            <DeltaBadge d={{ abs: e.excess.dVolume, pct: null }} unit=" kg" />
                          </td>
                          <td className="num">{fmtKg(e.volume)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {cur.cardio.size > 0 && (
            <section className="stack-sm">
              <h2>Cardio</h2>
              <div className="table-wrap card card-flush">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Exercício</th>
                      <th className="num">Sessões</th>
                      <th className="num">Última</th>
                      <th className="num">Tempo no mês</th>
                      <th className="num">Distância no mês</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...cur.cardio.entries()].map(([id, c]) => (
                      <tr key={id}>
                        <td>{c.name}</td>
                        <td className="num">{c.count}</td>
                        <td className="num mono">{fmtCardio(c.last)}</td>
                        <td className="num strong">{fmtNum(c.minutes)} min</td>
                        <td className="num">{c.distance ? `${fmtNum(c.distance)} km` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="stack-sm">
            <h2>Por treino</h2>
            {cur.workouts.size === 0 ? (
              <p className="muted">Nenhum treino neste mês.</p>
            ) : (
              <div className="table-wrap card card-flush">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Treino</th>
                      <th className="num">Sessões</th>
                      <th className="num">Volume ganho</th>
                      <th className="num">Volume total</th>
                      {hasPrev && <th className="num">vs {prevName}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {[...cur.workouts.entries()].map(([id, w]) => (
                      <tr key={id}>
                        <td>{w.name}</td>
                        <td className="num">{w.count}</td>
                        <td className="num">
                          {w.lifting ? <DeltaBadge d={{ abs: w.gain, pct: null }} unit=" kg" /> : <span className="muted">—</span>}
                        </td>
                        <td className="num strong">{w.lifting ? fmtKg(w.volume) : <span className="muted">cardio</span>}</td>
                        {hasPrev && (
                          <td className="num">
                            {w.lifting ? (
                              <DeltaBadge d={delta(w.volume, prev.workouts.get(id)?.volume ?? 0)} showAbs={false} />
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'registros' && (
        <section className="stack-sm" role="tabpanel">
          {r.monthList.length === 0 ? (
            <div className="card empty">Nenhum treino registrado em {monthName}.</div>
          ) : (
            <div className="table-wrap card card-flush">
              <table className="table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Treino</th>
                    <th className="num">Volume</th>
                    <th className="num">Excedente</th>
                    <th className="num">Cardio</th>
                    <th className="num">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r.monthList.map((s) => {
                    const c = cardioTotals([s]);
                    const lifting = hasLifting(s);
                    return (
                      <tr key={s.id}>
                        <td className="nowrap">{formatDateBR(s.date)}</td>
                        <td>{s.workoutName}</td>
                        <td className="num">{lifting ? fmtKg(volumeOf(s.entries)) : <span className="muted">—</span>}</td>
                        <td className="num">
                          {lifting ? (
                            <DeltaBadge d={{ abs: sessionGain(r.gains.get(s.id!)), pct: null }} unit=" kg" />
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="num muted">{c.sessions ? fmtCardio(c) : '—'}</td>
                        <td className="num">
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(s)}>
                            Ajustar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <SessionEditor session={editing} onClose={() => setEditing(null)} />
      <ExerciseHistory
        exerciseId={history?.id ?? null}
        name={history?.name ?? ''}
        year={ym.y}
        sessions={r.list}
        gains={r.gains}
        onClose={() => setHistory(null)}
      />
    </div>
  );
}
