import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { MUSCLE_GROUPS } from '../seed';
import { normalize } from '../utils';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  onClose: () => void;
  onPick: (exerciseIds: number[]) => void;
}

/** Seleciona um ou mais exercícios da base (com busca, filtro e criação rápida). */
export function ExercisePicker({ open, onClose, onPick }: Props) {
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []) ?? [];
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [selected, setSelected] = useState<number[]>([]);

  const filtered = useMemo(() => {
    const nq = normalize(q.trim());
    return exercises.filter((e) => (!group || e.group === group) && (!nq || normalize(e.name).includes(nq)));
  }, [exercises, q, group]);

  const close = () => {
    setSelected([]);
    setQ('');
    onClose();
  };

  const toggle = (id: number) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const createQuick = async () => {
    const name = q.trim().slice(0, 120);
    if (!name) return;
    const id = await db.exercises.add({ name, group: group || 'Outros', custom: true });
    setSelected((s) => [...s, id]);
    setQ('');
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Adicionar exercícios"
      footer={
        <>
          <span className="muted">{selected.length} selecionado(s)</span>
          <button type="button" className="btn btn-ghost" onClick={close}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selected.length}
            onClick={() => {
              onPick(selected);
              close();
            }}
          >
            Adicionar
          </button>
        </>
      }
    >
      <div className="toolbar">
        <input
          className="input grow"
          type="search"
          placeholder="Buscar exercício…"
          aria-label="Buscar exercício"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        <select className="input" aria-label="Grupo muscular" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Todos os grupos</option>
          {MUSCLE_GROUPS.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </div>

      <ul className="pick-list">
        {filtered.map((e) => (
          <li key={e.id}>
            <label className="pick-item">
              <input type="checkbox" checked={selected.includes(e.id!)} onChange={() => toggle(e.id!)} />
              <span className="grow">{e.name}</span>
              <span className="badge">{e.group}</span>
            </label>
          </li>
        ))}
      </ul>

      {filtered.length === 0 && (
        <div className="empty">
          <p>Nenhum exercício encontrado.</p>
          {q.trim() && (
            <button type="button" className="btn btn-outline" onClick={createQuick}>
              + Criar “{q.trim()}” {group ? `em ${group}` : ''}
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
