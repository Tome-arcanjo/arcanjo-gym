import type { CardioFields } from '../db';
import { clampField } from '../backup';

export type LoadField = 'sets' | 'reps' | 'weight' | 'minutes' | 'distance';

const FIELDS: Record<LoadField, { short: string; label: string; step: number; decimal: boolean }> = {
  sets: { short: 'séries', label: 'Séries', step: 1, decimal: false },
  reps: { short: 'reps', label: 'Repetições', step: 1, decimal: false },
  weight: { short: 'kg', label: 'Carga em kg', step: 0.5, decimal: true },
  minutes: { short: 'min', label: 'Minutos', step: 1, decimal: false },
  distance: { short: 'km', label: 'Distância em km', step: 0.1, decimal: true },
};

type Item = { sets: number; reps: number; weight: number } & CardioFields;

/** Campos numéricos de um exercício: séries/reps/kg, ou min/km se for cardio. */
export function LoadFields({
  item,
  name,
  onChange,
}: {
  item: Item;
  name: string;
  onChange: (field: LoadField, value: number) => void;
}) {
  const fields: LoadField[] = item.cardio ? ['minutes', 'distance'] : ['sets', 'reps', 'weight'];
  return (
    <>
      {fields.map((f) => (
        <label key={f} className="mini-field">
          <span>{FIELDS[f].short}</span>
          <input
            className="input input-num"
            type="number"
            min={0}
            step={FIELDS[f].step}
            inputMode={FIELDS[f].decimal ? 'decimal' : 'numeric'}
            aria-label={`${FIELDS[f].label} de ${name}`}
            value={item[f] ?? 0}
            onChange={(e) => onChange(f, clampField(f, Number(e.target.value)))}
          />
        </label>
      ))}
    </>
  );
}
