import { useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { completeWorkout, db, uncompleteWorkout, yearSessions } from '../db';
import { MonthNav, useMonth } from '../components/MonthNav';
import { daysInMonth, formatDateBR, monthPrefix, toISODate, WEEKDAYS_SHORT } from '../utils';

/** Calendário do mês: linhas = treinos, colunas = dias. Clique marca/desmarca. */
export function Checklist() {
  const { ym, shift } = useMonth();
  const prefix = monthPrefix(ym.y, ym.m);
  const workouts = useLiveQuery(() => db.workouts.toArray(), []) ?? [];
  const sessions = useLiveQuery(
    async () => (await yearSessions(ym.y)).filter((s) => s.date.startsWith(prefix)),
    [ym.y, prefix],
  ) ?? [];
  const wrapRef = useRef<HTMLDivElement>(null);

  // No celular a planilha rola na horizontal: centraliza a coluna de hoje
  useEffect(() => {
    const wrap = wrapRef.current;
    const th = wrap?.querySelector<HTMLElement>('th.is-today');
    if (wrap && th) wrap.scrollLeft = th.offsetLeft - wrap.clientWidth / 2;
  }, [prefix, workouts.length]);

  const today = toISODate(new Date());
  const days = Array.from({ length: daysInMonth(ym.y, ym.m) }, (_, i) => {
    const d = new Date(ym.y, ym.m, i + 1);
    return { day: i + 1, iso: toISODate(d), wd: d.getDay() };
  });
  const done = new Map(sessions.map((s) => [`${s.workoutId}|${s.date}`, s]));

  const toggle = async (workoutId: number, iso: string) => {
    const s = done.get(`${workoutId}|${iso}`);
    if (s) {
      if (confirm(`Desmarcar ${s.workoutName} em ${formatDateBR(iso)}?`)) await uncompleteWorkout(workoutId, iso);
    } else {
      await completeWorkout(workoutId, iso);
    }
  };

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1>Checklist</h1>
          <p className="muted small">
            {sessions.length} treino(s) no mês · clique num dia para marcar ou desmarcar
          </p>
        </div>
        <MonthNav ym={ym} onShift={shift} />
      </header>

      {workouts.length === 0 ? (
        <div className="card empty">Crie um treino para começar a marcar os dias.</div>
      ) : (
        <div className="table-wrap card card-flush" ref={wrapRef}>
          <table className="check-table">
            <colgroup>
              <col className="col-name" />
              {days.map((d) => (
                <col key={d.day} />
              ))}
              <col className="col-total" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="sticky-col">
                  Treino
                </th>
                {days.map((d) => (
                  <th
                    key={d.day}
                    scope="col"
                    className={[d.iso === today && 'is-today', (d.wd === 0 || d.wd === 6) && 'is-weekend']
                      .filter(Boolean)
                      .join(' ') || undefined}
                  >
                    <span className="wd">{WEEKDAYS_SHORT[d.wd][0]}</span>
                    {d.day}
                  </th>
                ))}
                <th scope="col" className="num">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {workouts.map((w) => {
                const count = sessions.filter((s) => s.workoutId === w.id).length;
                return (
                  <tr key={w.id}>
                    <th scope="row" className="sticky-col" title={w.name}>
                      {w.name}
                    </th>
                    {days.map((d) => {
                      const isDone = done.has(`${w.id}|${d.iso}`);
                      const planned = w.weekdays.includes(d.wd);
                      return (
                        <td key={d.day} className={d.iso === today ? 'is-today' : undefined}>
                          <button
                            type="button"
                            className={`cell${isDone ? ' cell-done' : ''}${planned ? ' cell-planned' : ''}`}
                            aria-pressed={isDone}
                            aria-label={`${w.name}, ${formatDateBR(d.iso)}${planned ? ' (programado)' : ''}`}
                            onClick={() => toggle(w.id!, d.iso)}
                          >
                            {isDone ? '✓' : ''}
                          </button>
                        </td>
                      );
                    })}
                    <td className="num strong">{count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="legend muted small">
        <span className="cell cell-done legend-swatch">✓</span> realizado
        <span className="cell cell-planned legend-swatch" /> programado
        <span className="legend-note">Os registros e ajustes do mês ficam em Relatório → Registros.</span>
      </p>
    </div>
  );
}
