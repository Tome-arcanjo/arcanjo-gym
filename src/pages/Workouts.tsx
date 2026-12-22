import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Workout, type WorkoutItem } from '../db';
import { Modal } from '../components/Modal';
import { ExercisePicker } from '../components/ExercisePicker';
import { LoadFields } from '../components/LoadFields';
import { LIMITS } from '../backup';
import { CARDIO_GROUP } from '../db';
import { fmtPlan } from '../progress';
import { fmtKg, uid, volumeOf, WEEKDAYS_SHORT } from '../utils';

type Draft = Omit<Workout, 'createdAt'> & { createdAt?: number };

const emptyDraft = (): Draft => ({ name: '', weekdays: [], items: [] });

export function Workouts() {
  const workouts = useLiveQuery(() => db.workouts.toArray(), []) ?? [];
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? [];
  const exMap = new Map(exercises.map((e) => [e.id!, e]));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picking, setPicking] = useState(false);

  const save = async () => {
    if (!draft || !draft.name.trim()) return;
    await db.workouts.put({ ...draft, name: draft.name.trim(), createdAt: draft.createdAt ?? Date.now() });
    setDraft(null);
  };

  const remove = async (w: Workout) => {
    if (!confirm(`Excluir o treino "${w.name}"? O histórico já registrado será mantido nos relatórios.`)) return;
    await db.workouts.delete(w.id!);
  };

  const updateItem = (u: string, patch: Partial<WorkoutItem>) =>
    setDraft((d) => d && { ...d, items: d.items.map((i) => (i.uid === u ? { ...i, ...patch } : i)) });

  const moveItem = (idx: number, dir: -1 | 1) =>
    setDraft((d) => {
      if (!d) return d;
      const items = [...d.items];
      const j = idx + dir;
      if (j < 0 || j >= items.length) return d;
      [items[idx], items[j]] = [items[j], items[idx]];
      return { ...d, items };
    });

  const toggleDay = (day: number) =>
    setDraft(
      (d) =>
        d && {
          ...d,
          weekdays: d.weekdays.includes(day)
            ? d.weekdays.filter((x) => x !== day)
            : [...d.weekdays, day].sort(),
        },
    );

  return (
    <div className="stack">
      <header className="page-header">
        <h1>Treinos</h1>
        <button type="button" className="btn btn-primary" onClick={() => setDraft(emptyDraft())}>
          + Novo treino
        </button>
      </header>

      {workouts.length === 0 ? (
        <div className="card empty">
          <p>Nenhum treino ainda. Crie o seu primeiro, ex.: “Treino A – Peito e Tríceps”.</p>
        </div>
      ) : (
        <div className="grid">
          {workouts.map((w) => (
            <article key={w.id} className="card">
              <header className="card-header">
                <div>
                  <h3>{w.name}</h3>
                  <span className="muted small">
                    {w.items.length} exercício(s)
                    {w.items.some((i) => !i.cardio) && ` · volume planejado ${fmtKg(volumeOf(w.items))}`}
                    {w.items.some((i) => i.cardio) && ' · com cardio'}
                  </span>
                </div>
              </header>
              <div className="chips" aria-label="Dias da semana">
                {WEEKDAYS_SHORT.map((label, d) => (
                  <span key={d} className={`chip chip-static${w.weekdays.includes(d) ? ' is-on' : ''}`}>
                    {label}
                  </span>
                ))}
              </div>
              <ul className="ex-lines">
                {w.items.map((it) => (
                  <li key={it.uid}>
                    <span>{exMap.get(it.exerciseId)?.name ?? 'Exercício removido'}</span>
                    <span className="muted mono">{fmtPlan(it)}</span>
                  </li>
                ))}
              </ul>
              <div className="card-actions">
                <button type="button" className="btn btn-danger-ghost" onClick={() => remove(w)}>
                  Excluir
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setDraft(structuredClone(w))}>
                  Editar
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={!!draft}
        wide
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Editar treino' : 'Novo treino'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primary" disabled={!draft?.name.trim()} onClick={save}>
              Salvar treino
            </button>
          </>
        }
      >
        {draft && (
          <div className="stack-sm">
            <label className="field">
              <span className="field-label">Nome do treino</span>
              <input
                className="input"
                value={draft.name}
                placeholder="Ex.: Treino A – Peito e Tríceps"
                maxLength={LIMITS.text}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                autoFocus
              />
            </label>

            <fieldset className="field">
              <legend className="field-label">Dias da semana</legend>
              <div className="chips">
                {WEEKDAYS_SHORT.map((label, d) => (
                  <button
                    key={d}
                    type="button"
                    className={`chip${draft.weekdays.includes(d) ? ' is-on' : ''}`}
                    aria-pressed={draft.weekdays.includes(d)}
                    onClick={() => toggleDay(d)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="field">
              <div className="row-between">
                <span className="field-label">Exercícios</span>
                <span className="muted small">Volume planejado: {fmtKg(volumeOf(draft.items))}</span>
              </div>
              {draft.items.length === 0 && <p className="muted">Nenhum exercício adicionado.</p>}
              <ol className="item-list">
                {draft.items.map((it, idx) => {
                  const name = exMap.get(it.exerciseId)?.name ?? 'Exercício removido';
                  return (
                    <li key={it.uid} className="item-row">
                      <div className="item-name">
                        <span className="item-index">{idx + 1}</span>
                        <span>{name}</span>
                      </div>
                      <div className="item-fields">
                        <LoadFields item={it} name={name} onChange={(f, v) => updateItem(it.uid, { [f]: v })} />
                        <div className="item-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={`Mover ${name} para cima`}
                            disabled={idx === 0}
                            onClick={() => moveItem(idx, -1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={`Mover ${name} para baixo`}
                            disabled={idx === draft.items.length - 1}
                            onClick={() => moveItem(idx, 1)}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-icon btn-sm"
                            aria-label={`Remover ${name}`}
                            onClick={() => setDraft({ ...draft, items: draft.items.filter((x) => x.uid !== it.uid) })}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <button type="button" className="btn btn-outline" onClick={() => setPicking(true)}>
                + Adicionar exercícios
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(ids) =>
          setDraft(
            (d) =>
              d && {
                ...d,
                items: [
                  ...d.items,
                  ...ids.slice(0, Math.max(0, LIMITS.itemsPerWorkout - d.items.length)).map((exerciseId) =>
                    exMap.get(exerciseId)?.group === CARDIO_GROUP
                      ? { uid: uid(), exerciseId, sets: 0, reps: 0, weight: 0, cardio: true, minutes: 30, distance: 0 }
                      : { uid: uid(), exerciseId, sets: 3, reps: 10, weight: 0 },
                  ),
                ],
              },
          )
        }
      />
    </div>
  );
}
