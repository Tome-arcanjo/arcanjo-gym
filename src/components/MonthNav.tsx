import { useState } from 'react';
import { MONTHS } from '../utils';

export interface YM {
  y: number;
  m: number; // 0-11
}

export function shiftYM({ y, m }: YM, d: number): YM {
  const dt = new Date(y, m + d, 1);
  return { y: dt.getFullYear(), m: dt.getMonth() };
}

/** Mês selecionado, sempre dentro do ano atual (escopo anual). */
export function useMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const [m, setM] = useState(now.getMonth());
  return {
    ym: { y: year, m } as YM,
    shift: (d: number) => setM((cur) => Math.min(11, Math.max(0, cur + d))),
  };
}

export function MonthNav({ ym, onShift }: { ym: YM; onShift: (d: number) => void }) {
  return (
    <div className="month-nav">
      <button
        type="button"
        className="btn btn-ghost btn-icon"
        onClick={() => onShift(-1)}
        disabled={ym.m === 0}
        aria-label="Mês anterior"
      >
        ‹
      </button>
      <span className="month-nav-label" aria-live="polite">
        {MONTHS[ym.m]} {ym.y}
      </span>
      <button
        type="button"
        className="btn btn-ghost btn-icon"
        onClick={() => onShift(1)}
        disabled={ym.m === 11}
        aria-label="Próximo mês"
      >
        ›
      </button>
    </div>
  );
}
