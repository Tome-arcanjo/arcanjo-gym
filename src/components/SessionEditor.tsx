import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, previousEntriesFor, saveSession, type Session } from '../db';
import { stagnationFor, type Stagnation } from '../progress';
import { formatDateBR } from '../utils';
import { StagnationAlert } from './StagnationAlert';
import { SetLogger } from './SetLogger';
import { SessionTotals } from './SessionTotals';
import { Modal } from './Modal';

interface Props {
  /** Registro a editar; sem `id` = novo registro (ainda não salvo). */
  session: Session | null;
  onClose: () => void;
}

/** Ajusta um treino registrado (usado no Relatório → Registros), série a série. */
export function SessionEditor({ session, onClose }: Props) {
  const [draft, setDraft] = useState<Session | null>(session);
  const [updateWorkout, setUpdateWorkout] = useState(false);
  const [alert, setAlert] = useState<Stagnation[] | null>(null);
  const isNew = draft?.id === undefined;

  useEffect(() => {
    setDraft(session);
    setAlert(null);
  }, [session]);

  const prevMap = useLiveQuery(
    () => (session ? previousEntriesFor(session.date, session.id) : undefined),
    [session?.date, session?.id],
  );

  const save = async () => {
    if (!draft) return;
    const finished = { ...draft, finished: undefined };
    await saveSession(finished, updateWorkout);
    const hits = await stagnationFor(finished);
    if (hits.length) setAlert(hits);
    else onClose();
  };

  const remove = async () => {
    if (!draft?.id) return;
    if (!confirm('Remover este registro de treino?')) return;
    await db.sessions.delete(draft.id);
    onClose();
  };

  if (alert) {
    return (
      <Modal
        open={!!session}
        onClose={onClose}
        title="Treino salvo"
        footer={
          <button type="button" className="btn btn-primary" onClick={onClose} autoFocus>
            Entendi
          </button>
        }
      >
        <StagnationAlert items={alert} />
      </Modal>
    );
  }

  return (
    <Modal
      open={!!session}
      onClose={onClose}
      wide
      title={draft ? `${isNew ? 'Registrar' : 'Ajustar'} ${draft.workoutName} · ${formatDateBR(draft.date)}` : ''}
      footer={
        <>
          {!isNew && (
            <button type="button" className="btn btn-danger-ghost" onClick={remove}>
              Remover registro
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Salvar
          </button>
        </>
      }
    >
      {draft && (
        <>
          <p className="muted">Registre a carga e as repetições de cada série. Séries sem repetições não contam.</p>
          <SetLogger entries={draft.entries} prevMap={prevMap} onChange={(entries) => setDraft({ ...draft, entries })} />
          <SessionTotals entries={draft.entries} prevMap={prevMap} />
          <label className="check-line">
            <input type="checkbox" checked={updateWorkout} onChange={(e) => setUpdateWorkout(e.target.checked)} />
            Atualizar o planejado com a maior carga feita
          </label>
        </>
      )}
    </Modal>
  );
}
