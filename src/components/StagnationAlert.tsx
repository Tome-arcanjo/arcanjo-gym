import { fmtDone, STAGNATION_STREAK, type Stagnation } from '../progress';
import { formatDateBR } from '../utils';

/** Aviso de exercícios sem progressão nas últimas sessões do MESMO treino. */
export function StagnationAlert({ items }: { items: Stagnation[] }) {
  if (!items.length) return null;
  return (
    <div className="alert" role="alert">
      <div className="alert-title">
        <span aria-hidden="true">⚠</span> Sem progressão nas {STAGNATION_STREAK} últimas sessões do mesmo treino
      </div>
      <ul className="alert-list">
        {items.map((s) => {
          const first = s.recent[0];
          return (
            <li key={s.key}>
              <span>
                <strong>{s.name}</strong> <span className="muted small">· {s.workoutName}</span>
              </span>
              <span className="muted small mono">
                {first.prev ? `${fmtDone(first.prev)} (${formatDateBR(first.prev.date)})` : ''}
                {s.recent.map((g, i) => (
                  <span key={i}> → {fmtDone(g.entry)}</span>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="muted small">
        Tente aumentar pelo menos 1 repetição, 1 série ou um pouco de carga na próxima vez que fizer esse treino.
      </p>
    </div>
  );
}
