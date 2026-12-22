import { yearSessions, type Session, type SessionEntry, type SetLog, type WorkoutItem } from './db';
import { fmtNum } from './utils';

/**
 * Progressão por EXCEDENTE: cada execução de um exercício é comparada com a
 * execução anterior do mesmo exercício (em qualquer treino/data).
 * Excedente de volume = volume atual − volume anterior.
 */

type Load = Pick<SessionEntry, 'sets' | 'reps' | 'weight'>;

/** Séries efetuadas (reps > 0). Registros antigos sem setLogs viram séries iguais. */
export const doneSets = (e: SessionEntry): SetLog[] =>
  (e.setLogs ?? Array.from({ length: e.sets }, () => ({ weight: e.weight, reps: e.reps }))).filter((x) => x.reps > 0);

/** Resumo do efetuado: nº de séries, total de reps, carga máxima e volume. */
export function doneSummary(e: SessionEntry) {
  const list = doneSets(e);
  return {
    sets: list.length,
    reps: list.reduce((s, x) => s + x.reps, 0),
    weight: list.reduce((m, x) => Math.max(m, x.weight), 0),
    volume: list.reduce((s, x) => s + x.reps * x.weight, 0),
  };
}

export interface Excess {
  dSets: number;
  dReps: number;
  dWeight: number;
  dVolume: number;
}

export interface EntryGain extends Excess {
  entry: SessionEntry;
  prev: (SessionEntry & { date: string }) | null; // null = primeira vez (sem excedente)
}

export const ZERO: Excess = { dSets: 0, dReps: 0, dWeight: 0, dVolume: 0 };

/**
 * Excedente do efetuado sobre o efetuado anterior:
 * séries feitas, total de repetições, carga máxima e volume.
 */
export function excessOf(cur: SessionEntry, prev: SessionEntry | null | undefined): Excess {
  if (!prev || cur.cardio) return ZERO;
  const a = doneSummary(cur);
  const b = doneSummary(prev);
  return { dSets: a.sets - b.sets, dReps: a.reps - b.reps, dWeight: a.weight - b.weight, dVolume: a.volume - b.volume };
}

export const addExcess = (a: Excess, b: Excess): Excess => ({
  dSets: a.dSets + b.dSets,
  dReps: a.dReps + b.dReps,
  dWeight: a.dWeight + b.dWeight,
  dVolume: a.dVolume + b.dVolume,
});

export const sortSessions = (a: Session, b: Session) =>
  a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0);

/**
 * Calcula o excedente de cada exercício de cada registro (chave = id do registro).
 * Escopo anual: a comparação recomeça a cada ano (1º registro do ano não tem excedente).
 */
export function computeGains(sessions: Session[]) {
  const last = new Map<string, SessionEntry & { date: string }>();
  const out = new Map<number, EntryGain[]>();
  for (const s of [...sessions].sort(sortSessions)) {
    const year = s.date.slice(0, 4);
    const gains = s.entries.map((entry) => {
      const prev = last.get(`${year}|${entry.exerciseId}`) ?? null;
      return { entry, prev, ...excessOf(entry, prev) };
    });
    for (const e of s.entries) last.set(`${year}|${e.exerciseId}`, { ...e, date: s.date });
    out.set(s.id!, gains);
  }
  return out;
}

/** Quantos registros seguidos sem progressão disparam o alerta. */
export const STAGNATION_STREAK = 2;

export interface Stagnation {
  key: string; // `${workoutId}|${exerciseId}`
  workoutId: number;
  workoutName: string;
  exerciseId: number;
  name: string;
  recent: EntryGain[]; // os últimos registros sem progressão (mais antigo → mais recente)
}

/**
 * Alerta de estagnação, POR TREINO: cada exercício é comparado só com a sessão anterior
 * do MESMO treino (ex.: Supino no Treino A × Supino no Treino A anterior).
 * Dispara quando as 2 últimas sessões daquele treino não tiveram progressão
 * (excedente de volume ≤ 0: diminuiu ou ficou igual, nem 1 repetição a mais).
 * Ignora cardio, treinos em andamento e exercícios sem nenhuma série feita na sessão.
 */
export function findStagnant(sessions: Session[]) {
  const last = new Map<string, SessionEntry & { date: string }>();
  const history = new Map<string, { workoutId: number; workoutName: string; list: EntryGain[] }>();
  for (const s of [...sessions].sort(sortSessions)) {
    if (s.finished === false) continue;
    const year = s.date.slice(0, 4);
    for (const entry of s.entries) {
      if (entry.cardio || doneSummary(entry).sets === 0) continue;
      const chain = `${year}|${s.workoutId}|${entry.exerciseId}`;
      const prev = last.get(chain) ?? null;
      const h = history.get(chain) ?? { workoutId: s.workoutId, workoutName: s.workoutName, list: [] };
      h.workoutName = s.workoutName;
      h.list.push({ entry, prev, ...excessOf(entry, prev) });
      history.set(chain, h);
      last.set(chain, { ...entry, date: s.date });
    }
  }
  const out = new Map<string, Stagnation>();
  for (const { workoutId, workoutName, list } of history.values()) {
    const recent = list.slice(-STAGNATION_STREAK);
    if (recent.length === STAGNATION_STREAK && recent.every((g) => g.prev && g.dVolume <= 0)) {
      const exerciseId = recent[0].entry.exerciseId;
      const key = `${workoutId}|${exerciseId}`;
      out.set(key, { key, workoutId, workoutName, exerciseId, name: recent[recent.length - 1].entry.exerciseName, recent });
    }
  }
  return out;
}

export const sessionGain = (gains: EntryGain[] | undefined) =>
  (gains ?? []).reduce((sum, g) => sum + g.dVolume, 0);

const signed = (n: number) => `${n > 0 ? '+' : ''}${fmtNum(n)}`;

/** Ex.: "+1 série · +2 reps · +2,5 kg máx." (reps = total de repetições; kg = carga máxima). */
export function fmtExcess(x: Excess) {
  const parts: string[] = [];
  if (x.dSets) parts.push(`${signed(x.dSets)} ${Math.abs(x.dSets) === 1 ? 'série' : 'séries'}`);
  if (x.dReps) parts.push(`${signed(x.dReps)} ${Math.abs(x.dReps) === 1 ? 'rep' : 'reps'}`);
  if (x.dWeight) parts.push(`${signed(x.dWeight)} kg máx.`);
  return parts.length ? parts.join(' · ') : 'sem mudança';
}

/** Planejado: "4×10 · 60 kg". */
export const fmtLoad = (e: Load) => `${e.sets}×${e.reps} · ${fmtNum(e.weight)} kg`;

/**
 * Efetuado, série a série.
 * Mesma carga em todas: "60 kg × 10/10/8". Cargas diferentes: "60×10 · 60×9 · 55×8 kg".
 */
export function fmtSets(e: SessionEntry) {
  const list = doneSets(e);
  if (!list.length) return '—';
  if (list.every((x) => x.weight === list[0].weight)) {
    return `${fmtNum(list[0].weight)} kg × ${list.map((x) => x.reps).join('/')}`;
  }
  return `${list.map((x) => `${fmtNum(x.weight)}×${x.reps}`).join(' · ')} kg`;
}

// ---------- Cardio ----------

type CardioLoad = Pick<SessionEntry, 'minutes' | 'distance'>;

export const fmtCardio = (e: CardioLoad) =>
  `${fmtNum(e.minutes ?? 0)} min${e.distance ? ` · ${fmtNum(e.distance)} km` : ''}`;

/** Planejado de um item de treino (musculação ou cardio). */
export const fmtPlan = (e: Pick<WorkoutItem, 'sets' | 'reps' | 'weight' | 'cardio' | 'minutes' | 'distance'>) =>
  e.cardio ? fmtCardio(e) : fmtLoad(e);

/** Efetuado de um exercício registrado (musculação ou cardio). */
export const fmtDone = (e: SessionEntry) => (e.cardio ? fmtCardio(e) : fmtSets(e));

export interface CardioDelta {
  dMinutes: number;
  dDistance: number;
}

export const cardioDelta = (cur: CardioLoad, prev: CardioLoad | null | undefined): CardioDelta | null =>
  prev ? { dMinutes: (cur.minutes ?? 0) - (prev.minutes ?? 0), dDistance: (cur.distance ?? 0) - (prev.distance ?? 0) } : null;

export function fmtCardioDelta(d: CardioDelta) {
  const parts: string[] = [];
  if (d.dMinutes) parts.push(`${signed(d.dMinutes)} min`);
  if (d.dDistance) parts.push(`${signed(d.dDistance)} km`);
  return parts.length ? parts.join(' · ') : 'sem mudança';
}

export interface CardioTotals {
  sessions: number; // quantas vezes fez cardio
  minutes: number;
  distance: number;
}

export function cardioTotals(sessions: Session[]): CardioTotals {
  const t: CardioTotals = { sessions: 0, minutes: 0, distance: 0 };
  for (const s of sessions) {
    const list = s.entries.filter((e) => e.cardio);
    if (!list.length) continue;
    t.sessions++;
    for (const e of list) {
      t.minutes += e.minutes ?? 0;
      t.distance += e.distance ?? 0;
    }
  }
  return t;
}

/** Depois de salvar um treino: exercícios DESTE treino que ficaram 2 sessões seguidas sem progressão. */
export async function stagnationFor(session: Session) {
  const list = await yearSessions(Number(session.date.slice(0, 4)));
  const ids = new Set(session.entries.map((e) => e.exerciseId));
  return [...findStagnant(list).values()].filter((x) => x.workoutId === session.workoutId && ids.has(x.exerciseId));
}
