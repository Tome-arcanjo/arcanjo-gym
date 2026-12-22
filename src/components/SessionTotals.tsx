import type { PrevEntry, SessionEntry } from '../db';
import { cardioTotals, excessOf, fmtCardio } from '../progress';
import { fmtKg, plannedVolumeOf, volumeOf } from '../utils';
import { DeltaBadge } from './DeltaBadge';

/** Totais de um treino: planejado × efetuado × excedente sobre a sessão anterior. */
export function SessionTotals({ entries, prevMap }: { entries: SessionEntry[]; prevMap?: Map<number, PrevEntry> }) {
  const lifting = entries.filter((e) => !e.cardio);
  const cardio = cardioTotals([{ workoutId: 0, workoutName: '', date: '', entries }]);
  const planned = plannedVolumeOf(lifting);
  const done = volumeOf(lifting);
  let excess = 0;
  let prevVolume = 0;
  for (const e of lifting) {
    const prev = prevMap?.get(e.exerciseId);
    if (!prev) continue;
    excess += excessOf(e, prev).dVolume;
    prevVolume += volumeOf([prev]);
  }

  return (
    <div className="excess-total">
      {lifting.length > 0 && (
        <>
          <div>
            <span className="stat-label">Planejado</span>
            <strong>{fmtKg(planned)}</strong>
          </div>
          <div>
            <span className="stat-label">Efetuado</span>
            <strong>{fmtKg(done)}</strong>
            {planned > 0 && <DeltaBadge d={{ abs: done - planned, pct: null }} unit=" kg vs planejado" />}
          </div>
          <div>
            <span className="stat-label">Excedente sobre a sessão anterior</span>
            <DeltaBadge d={{ abs: excess, pct: prevVolume > 0 ? (excess / prevVolume) * 100 : null }} unit=" kg" />
          </div>
        </>
      )}
      {cardio.sessions > 0 && (
        <div>
          <span className="stat-label">Cardio</span>
          <strong>{fmtCardio(cardio)}</strong>
        </div>
      )}
    </div>
  );
}
