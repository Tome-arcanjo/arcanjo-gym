import { fmtNum, type Delta } from '../utils';

/** Mostra variação com seta + sinal (nunca só cor). */
export function DeltaBadge({ d, unit = '', showAbs = true }: { d: Delta; unit?: string; showAbs?: boolean }) {
  const dir = d.abs > 0 ? 'up' : d.abs < 0 ? 'down' : 'flat';
  const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■';
  const sign = d.abs > 0 ? '+' : '';
  const parts: string[] = [];
  if (showAbs) parts.push(`${sign}${fmtNum(d.abs)}${unit}`);
  if (d.pct !== null) parts.push(`${d.pct > 0 ? '+' : ''}${fmtNum(d.pct)}%`);
  if (!parts.length) parts.push('—');
  return (
    <span className={`delta delta-${dir}`}>
      <span aria-hidden="true">{arrow}</span> {parts.join(' · ')}
    </span>
  );
}
