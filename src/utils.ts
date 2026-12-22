import type { SessionEntry, WorkoutItem } from './db';

export const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEKDAYS_LONG = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];
export const MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const pad = (n: number) => String(n).padStart(2, '0');

/** Data local em YYYY-MM-DD (evita o deslocamento de fuso do toISOString). */
export const toISODate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseISODate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** Prefixo "YYYY-MM" para buscar sessões do mês. */
export const monthPrefix = (y: number, m: number) => `${y}-${pad(m + 1)}`;

export const formatDateBR = (iso: string) => {
  const d = parseISODate(iso);
  return `${WEEKDAYS_SHORT[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};

/**
 * Volume = séries × repetições × carga.
 * Para registros com séries individuais (setLogs): soma de reps × carga de cada série feita.
 */
type VolumeSource = Pick<SessionEntry | WorkoutItem, 'sets' | 'reps' | 'weight'> & { setLogs?: SessionEntry['setLogs'] };
export const volumeOf = (entries: VolumeSource[]) =>
  entries.reduce(
    (sum, e) =>
      sum +
      (e.setLogs ? e.setLogs.reduce((s, x) => s + x.reps * x.weight, 0) : e.sets * e.reps * e.weight),
    0,
  );

/** Volume planejado (ignora o efetuado). */
export const plannedVolumeOf = (entries: Array<Pick<WorkoutItem, 'sets' | 'reps' | 'weight'>>) =>
  entries.reduce((sum, e) => sum + e.sets * e.reps * e.weight, 0);

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const fmtNum = (n: number) => nf.format(n);
export const fmtKg = (n: number) => `${nf.format(n)} kg`;

export interface Delta {
  abs: number;
  pct: number | null; // null quando a base é zero
}
export const delta = (current: number, previous: number): Delta => ({
  abs: current - previous,
  pct: previous > 0 ? ((current - previous) / previous) * 100 : null,
});

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto && window.isSecureContext
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Normaliza texto para busca (sem acento, minúsculo). */
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
