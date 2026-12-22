import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, workoutsUsingExercise, type Exercise } from '../db';
import { MUSCLE_GROUPS } from '../seed';
import { Modal } from '../components/Modal';
import { normalize } from '../utils';
import { LIMITS } from '../backup';

export function Exercises() {
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []) ?? [];
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [draft, setDraft] = useState<Exercise | null>(null);

  const grouped = useMemo(() => {
    const nq = normalize(q.trim());
    const list = exercises.filter((e) => (!group || e.group === group) && (!nq || normalize(e.name).includes(nq)));
    const map = new Map<string, Exercise[]>();
    for (const g of MUSCLE_GROUPS) map.set(g, []);
    for (const e of list) {
      if (!map.has(e.group)) map.set(e.group, []);
      map.get(e.group)!.push(e);
    }
    return [...map.entries()].filter(([, l]) => l.length);
  }, [exercises, q, group]);

  const save = async () => {
    if (!draft || !draft.name.trim()) return;
    await db.exercises.put({ ...draft, name: draft.name.trim() });
    setDraft(null);
  };

  const remove = async (e: Exercise) => {
    const used = await workoutsUsingExercise(e.id!);
    if (used.length) {
      alert(`"${e.name}" está em uso nos treinos: ${used.map((w) => w.name).join(', ')}. Remova-o dos treinos antes.`);
      return;
    }
    if (confirm(`Excluir o exercício "${e.name}"?`)) await db.exercises.delete(e.id!);
  };

  return (
    <div className="stack">
      <header className="page-header">
        <h1>Exercícios</h1>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setDraft({ name: '', group: group || 'Peito', custom: true })}
        >
          + Novo exercício
        </button>
      </header>

      <div className="toolbar">
        <input
          className="input grow"
          type="search"
          placeholder={`Buscar entre ${exercises.length} exercícios…`}
          aria-label="Buscar exercício"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select className="input" aria-label="Filtrar por grupo" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Todos os grupos</option>
          {MUSCLE_GROUPS.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </div>

      {grouped.length === 0 && <p className="muted">Nenhum exercício encontrado.</p>}

      {grouped.map(([g, list]) => (
        <section key={g} className="stack-sm">
          <h2 className="group-title">
            {g} <span className="muted small">({list.length})</span>
          </h2>
          <ul className="list">
            {list.map((e) => (
              <li key={e.id} className="list-item">
                <span className="grow">{e.name}</span>
                {e.custom && <span className="badge badge-accent">Meu</span>}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft({ ...e })}>
                  Editar
                </button>
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm btn-icon"
                  aria-label={`Excluir ${e.name}`}
                  onClick={() => remove(e)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Editar exercício' : 'Novo exercício'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primary" disabled={!draft?.name.trim()} onClick={save}>
              Salvar
            </button>
          </>
        }
      >
        {draft && (
          <form
            className="stack-sm"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <label className="field">
              <span className="field-label">Nome</span>
              <input
                className="input"
                maxLength={LIMITS.text}
                value={draft.name}
                autoFocus
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Grupo muscular</span>
              <select className="input" value={draft.group} onChange={(e) => setDraft({ ...draft, group: e.target.value })}>
                {MUSCLE_GROUPS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
          </form>
        )}
      </Modal>
    </div>
  );
}
