import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  buildSession,
  db,
  previousEntriesFor,
  saveSession,
  uncompleteWorkout,
  yearSessions,
  type Exercise,
  type Session,
  type Workout,
} from '../db';
import { Modal } from '../components/Modal';
import { SetLogger } from '../components/SetLogger';
import { SessionTotals } from '../components/SessionTotals';
import { StagnationAlert } from '../components/StagnationAlert';
import { findStagnant, fmtDone, fmtPlan, stagnationFor, type Stagnation } from '../progress';
import { fmtKg, plannedVolumeOf, toISODate, WEEKDAYS_LONG, WEEKDAYS_SHORT, MONTHS } from '../utils';

export function Today({ goTo }: { goTo: (tab: string) => void }) {
  const now = new Date();
  const today = toISODate(now);
  const wd = now.getDay();
  const year = now.getFullYear();

  const workouts = useLiveQuery(() => db.workouts.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const allSessions = useLiveQuery(() => yearSessions(year), [year]);
  const stagnant = useMemo(() => [...findStagnant(allSessions ?? []).values()], [allSessions]);
  const todaySessions = (allSessions ?? []).filter((s) => s.date === today);
  const [extraIds, setExtraIds] = useState<number[]>([]);
  const [extra, setExtra] = useState('');
  const [alert, setAlert] = useState<Stagnation[] | null>(null);

  if (!workouts || !exercises || !allSessions) return null;

  const exMap = new Map(exercises.map((e) => [e.id!, e]));
  const doneIds = new Set(todaySessions.map((s) => s.workoutId));
  const shown = workouts.filter((w) => w.weekdays.includes(wd) || doneIds.has(w.id!) || extraIds.includes(w.id!));
  const others = workouts.filter((w) => !shown.includes(w));

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <p className="eyebrow">{WEEKDAYS_LONG[wd]}</p>
          <h1>
            {now.getDate()} de {MONTHS[now.getMonth()].toLowerCase()}
          </h1>
        </div>
      </header>

      <div className="split">
        <div className="stack">
          {workouts.length === 0 ? (
            <div className="card empty">
              <p>Você ainda não criou nenhum treino.</p>
              <button type="button" className="btn btn-primary" onClick={() => goTo('treinos')}>
                Criar primeiro treino
              </button>
            </div>
          ) : shown.length === 0 ? (
            <div className="card empty">
              <p>Nenhum treino programado para {WEEKDAYS_LONG[wd].toLowerCase()}. Dia de descanso?</p>
            </div>
          ) : (
            shown.map((w) => (
              <WorkoutDay
                key={w.id}
                workout={w}
                exMap={exMap}
                date={today}
                session={todaySessions.find((s) => s.workoutId === w.id)}
                onFinished={(hits) => hits.length && setAlert(hits)}
              />
            ))
          )}

          {others.length > 0 && (
            <div className="toolbar">
              <select
                className="input grow"
                aria-label="Fazer outro treino hoje"
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
              >
                <option value="">Vai fazer outro treino hoje?</option>
                {others.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline"
                disabled={!extra}
                onClick={() => {
                  setExtraIds((ids) => [...ids, Number(extra)]);
                  setExtra('');
                }}
              >
                Adicionar
              </button>
            </div>
          )}
        </div>

        <aside className="stack-sm">
          <StagnationAlert items={stagnant} />
          <h2>Semana</h2>
          <div className="week">
            {WEEKDAYS_SHORT.map((label, d) => {
              const list = workouts.filter((w) => w.weekdays.includes(d));
              return (
                <div key={d} className={`week-day${d === wd ? ' is-today' : ''}`}>
                  <span className="week-day-label">{label}</span>
                  <div className="week-items">
                    {list.length ? (
                      list.map((w) => (
                        <span key={w.id} className="week-item">
                          {w.name}
                        </span>
                      ))
                    ) : (
                      <span className="week-rest">Descanso</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      <Modal
        open={!!alert}
        onClose={() => setAlert(null)}
        title="Treino finalizado"
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setAlert(null)} autoFocus>
            Entendi
          </button>
        }
      >
        <StagnationAlert items={alert ?? []} />
      </Modal>
    </div>
  );
}

/**
 * Um treino do dia: o PLANEJADO em cima e o EFETUADO embaixo, série a série.
 * O efetuado é salvo automaticamente a cada alteração (não se perde se fechar o app).
 */
function WorkoutDay({
  workout,
  exMap,
  date,
  session,
  onFinished,
}: {
  workout: Workout;
  exMap: Map<number, Exercise>;
  date: string;
  session?: Session;
  onFinished: (hits: Stagnation[]) => void;
}) {
  const [draft, setDraft] = useState<Session | null>(session ?? null);
  const [updatePlan, setUpdatePlan] = useState(true);
  const timer = useRef<number>();
  const pending = useRef<Session | null>(null);

  // Sem registro salvo: monta um rascunho a partir do planejado
  useEffect(() => {
    if (session) {
      // rascunho local acabou de ser salvo: só recebe o id (não sobrescreve o que está sendo digitado)
      setDraft((d) => (d && (d.id === undefined || d.id === session.id) ? { ...d, id: session.id } : session));
    } else {
      buildSession(workout.id!, date).then(setDraft);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, workout.id, date]);

  const prevMap = useLiveQuery(() => previousEntriesFor(date, draft?.id), [date, draft?.id]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const s = pending.current;
    if (!s) return;
    pending.current = null;
    const id = await saveSession(s, false);
    setDraft((d) => (d && d.id === undefined ? { ...d, id } : d));
  }, []);

  // salva o que estiver pendente ao sair da tela
  useEffect(() => () => void flush(), [flush]);

  const change = (next: Session) => {
    setDraft(next);
    pending.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 500);
  };

  if (!draft) return null;

  const editing = draft.finished === false;
  const started = draft.id !== undefined;

  const finish = async () => {
    window.clearTimeout(timer.current);
    pending.current = null;
    const done = { ...draft, finished: undefined };
    const id = await saveSession(done, updatePlan);
    setDraft({ ...done, id });
    onFinished(await stagnationFor(done));
  };

  const reopen = () => change({ ...draft, finished: false });

  const undo = async () => {
    if (!confirm(`Apagar o registro de ${workout.name} de hoje?`)) return;
    window.clearTimeout(timer.current);
    pending.current = null;
    await uncompleteWorkout(workout.id!, date);
  };

  const hasDone = draft.entries.some((e) => (e.cardio ? (e.minutes ?? 0) > 0 : (e.setLogs ?? []).some((s) => s.reps > 0)));
  const plannedLifting = workout.items.filter((i) => !i.cardio);

  return (
    <section className="stack-sm">
      <article className="card">
        <header className="card-header">
          <div>
            <p className="eyebrow">Planejado</p>
            <h3>{workout.name}</h3>
            <span className="muted small">
              {workout.items.length} exercício(s)
              {plannedLifting.length > 0 && ` · ${fmtKg(plannedVolumeOf(plannedLifting))}`}
            </span>
          </div>
        </header>
        <ul className="ex-lines">
          {workout.items.map((it) => (
            <li key={it.uid}>
              <span>{exMap.get(it.exerciseId)?.name ?? '—'}</span>
              <span className="muted mono">{fmtPlan(it)}</span>
            </li>
          ))}
        </ul>
      </article>

      <article className={`card${!editing && started ? ' card-done' : ''}`}>
        <header className="card-header">
          <div>
            <p className="eyebrow">Treino efetuado</p>
            <h3>{editing ? 'Registre série a série' : 'Concluído'}</h3>
          </div>
          {started && (
            <span className={`badge ${editing ? '' : 'badge-accent'}`}>
              {editing ? '● em andamento · salvo' : '✓ finalizado'}
            </span>
          )}
        </header>

        {editing ? (
          <SetLogger entries={draft.entries} prevMap={prevMap} onChange={(entries) => change({ ...draft, entries })} />
        ) : (
          <ul className="ex-lines">
            {draft.entries.map((e, i) => (
              <li key={i}>
                <span>{e.exerciseName}</span>
                <span className="muted mono">{fmtDone(e)}</span>
              </li>
            ))}
          </ul>
        )}

        <SessionTotals entries={draft.entries} prevMap={prevMap} />

        <div className="card-actions">
          {started && (
            <button type="button" className="btn btn-danger-ghost" onClick={undo}>
              Apagar registro
            </button>
          )}
          <span className="grow" />
          {editing ? (
            <>
              <label className="check-line small">
                <input type="checkbox" checked={updatePlan} onChange={(e) => setUpdatePlan(e.target.checked)} />
                Atualizar planejado com a maior carga
              </label>
              <button type="button" className="btn btn-primary" disabled={!hasDone} onClick={finish}>
                Finalizar treino
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-outline" onClick={reopen}>
              Editar séries
            </button>
          )}
        </div>
      </article>
    </section>
  );
}
