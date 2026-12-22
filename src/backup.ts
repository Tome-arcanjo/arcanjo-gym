import type { Exercise, Session, SessionEntry, SetLog, Workout, WorkoutItem } from './db';

/**
 * Validação de backup (importação).
 * Tudo é conferido ANTES de mexer no banco; qualquer campo inválido rejeita o arquivo inteiro.
 * Os objetos são reconstruídos só com os campos conhecidos (campos extras são descartados).
 */

// ---------- Limites ----------
export const LIMITS = {
  fileBytes: 20 * 1024 * 1024, // 20 MB
  exercises: 5_000,
  workouts: 500,
  sessions: 20_000,
  itemsPerWorkout: 60,
  entriesPerSession: 60,
  setsPerExercise: 20, // limite de séries (planejadas e efetuadas)
  reps: 1_000,
  weightKg: 2_000,
  minutes: 1_440,
  distanceKm: 1_000,
  text: 120,
  uid: 100,
} as const;

export class BackupError extends Error {}

const fail = (path: string, msg: string): never => {
  throw new BackupError(`Backup inválido em "${path}": ${msg}. Nada foi importado.`);
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function obj(v: unknown, path: string) {
  if (!isObj(v)) fail(path, 'deveria ser um objeto');
  return v as Record<string, unknown>;
}

function arr(v: unknown, path: string, max: number) {
  if (!Array.isArray(v)) fail(path, 'deveria ser uma lista');
  const a = v as unknown[];
  if (a.length > max) fail(path, `tem ${a.length} itens (máximo ${max})`);
  return a;
}

function str(v: unknown, path: string, max: number, { allowEmpty = false } = {}) {
  if (typeof v !== 'string') fail(path, 'deveria ser texto');
  const s = (v as string).trim();
  if (!allowEmpty && !s) fail(path, 'não pode ser vazio');
  if (s.length > max) fail(path, `texto maior que ${max} caracteres`);
  return s;
}

function bool(v: unknown, path: string) {
  if (typeof v !== 'boolean') fail(path, 'deveria ser verdadeiro/falso');
  return v as boolean;
}

/** Número finito, não negativo, até `max`; inteiro se `int`. */
function num(v: unknown, path: string, max: number, { int = false } = {}) {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'deveria ser um número finito');
  const n = v as number;
  if (n < 0) fail(path, 'não pode ser negativo');
  if (n > max) fail(path, `maior que o máximo permitido (${max})`);
  if (int && !Number.isInteger(n)) fail(path, 'deveria ser um número inteiro');
  return n;
}

/** Id: inteiro positivo. */
function id(v: unknown, path: string) {
  const n = num(v, path, Number.MAX_SAFE_INTEGER, { int: true });
  if (n < 1) fail(path, 'deveria ser um inteiro positivo');
  return n;
}

/** Data no formato YYYY-MM-DD e existente no calendário. */
function date(v: unknown, path: string) {
  const s = str(v, path, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) fail(path, 'data deveria estar no formato AAAA-MM-DD');
  const [y, mo, d] = [Number(m![1]), Number(m![2]), Number(m![3])];
  const dt = new Date(y, mo - 1, d);
  if (y < 2000 || y > 2100 || dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
    fail(path, 'data inexistente');
  }
  return s;
}

function optional<T>(o: Record<string, unknown>, key: string, parse: (v: unknown) => T): T | undefined {
  return o[key] === undefined ? undefined : parse(o[key]);
}

function uniqueIds<T extends { id?: number }>(list: T[], path: string) {
  const seen = new Set<number>();
  list.forEach((x, i) => {
    if (seen.has(x.id!)) fail(`${path}[${i}].id`, `id ${x.id} repetido`);
    seen.add(x.id!);
  });
}

// ---------- Entidades ----------

function exercise(v: unknown, p: string): Exercise {
  const o = obj(v, p);
  return {
    id: id(o.id, `${p}.id`),
    name: str(o.name, `${p}.name`, LIMITS.text),
    group: str(o.group, `${p}.group`, LIMITS.text),
    custom: bool(o.custom, `${p}.custom`),
  };
}

function cardioFields(o: Record<string, unknown>, p: string) {
  const cardio = optional(o, 'cardio', (v) => bool(v, `${p}.cardio`));
  const minutes = optional(o, 'minutes', (v) => num(v, `${p}.minutes`, LIMITS.minutes));
  const distance = optional(o, 'distance', (v) => num(v, `${p}.distance`, LIMITS.distanceKm));
  return {
    ...(cardio !== undefined && { cardio }),
    ...(minutes !== undefined && { minutes }),
    ...(distance !== undefined && { distance }),
  };
}

function load(o: Record<string, unknown>, p: string) {
  return {
    sets: num(o.sets, `${p}.sets`, LIMITS.setsPerExercise, { int: true }),
    reps: num(o.reps, `${p}.reps`, LIMITS.reps, { int: true }),
    weight: num(o.weight, `${p}.weight`, LIMITS.weightKg),
  };
}

function workoutItem(v: unknown, p: string, exerciseIds: Set<number>): WorkoutItem {
  const o = obj(v, p);
  const exerciseId = id(o.exerciseId, `${p}.exerciseId`);
  if (!exerciseIds.has(exerciseId)) fail(`${p}.exerciseId`, `exercício ${exerciseId} não existe no backup`);
  return {
    uid: str(o.uid, `${p}.uid`, LIMITS.uid),
    exerciseId,
    ...load(o, p),
    ...cardioFields(o, p),
  };
}

function workout(v: unknown, p: string, exerciseIds: Set<number>): Workout {
  const o = obj(v, p);
  const weekdays = arr(o.weekdays, `${p}.weekdays`, 7).map((d, i) => num(d, `${p}.weekdays[${i}]`, 6, { int: true }));
  if (new Set(weekdays).size !== weekdays.length) fail(`${p}.weekdays`, 'dia da semana repetido');
  const items = arr(o.items, `${p}.items`, LIMITS.itemsPerWorkout).map((it, i) =>
    workoutItem(it, `${p}.items[${i}]`, exerciseIds),
  );
  if (new Set(items.map((i) => i.uid)).size !== items.length) fail(`${p}.items`, 'uid de item repetido');
  return {
    id: id(o.id, `${p}.id`),
    name: str(o.name, `${p}.name`, LIMITS.text),
    weekdays,
    items,
    createdAt: num(o.createdAt, `${p}.createdAt`, Number.MAX_SAFE_INTEGER),
  };
}

function setLog(v: unknown, p: string): SetLog {
  const o = obj(v, p);
  return {
    weight: num(o.weight, `${p}.weight`, LIMITS.weightKg),
    reps: num(o.reps, `${p}.reps`, LIMITS.reps, { int: true }),
  };
}

function sessionEntry(v: unknown, p: string): SessionEntry {
  const o = obj(v, p);
  const setLogs = optional(o, 'setLogs', (x) =>
    arr(x, `${p}.setLogs`, LIMITS.setsPerExercise).map((s, i) => setLog(s, `${p}.setLogs[${i}]`)),
  );
  return {
    // registros antigos podem citar exercícios já apagados: o nome fica guardado no próprio registro
    exerciseId: id(o.exerciseId, `${p}.exerciseId`),
    exerciseName: str(o.exerciseName, `${p}.exerciseName`, LIMITS.text),
    ...load(o, p),
    ...(setLogs && { setLogs }),
    ...cardioFields(o, p),
  };
}

function session(v: unknown, p: string): Session {
  const o = obj(v, p);
  const finished = optional(o, 'finished', (x) => bool(x, `${p}.finished`));
  return {
    id: id(o.id, `${p}.id`),
    // registros antigos podem citar treinos já apagados (o histórico é mantido)
    workoutId: id(o.workoutId, `${p}.workoutId`),
    workoutName: str(o.workoutName, `${p}.workoutName`, LIMITS.text),
    date: date(o.date, `${p}.date`),
    entries: arr(o.entries, `${p}.entries`, LIMITS.entriesPerSession).map((e, i) =>
      sessionEntry(e, `${p}.entries[${i}]`),
    ),
    ...(finished !== undefined && { finished }),
  };
}

// ---------- Arquivo ----------

export interface ValidBackup {
  exercises: Exercise[];
  workouts: Workout[];
  sessions: Session[];
}

/** Valida o backup inteiro. Lança BackupError com o caminho do primeiro campo inválido. */
export function validateBackup(data: unknown): ValidBackup {
  const d = obj(data, 'arquivo');
  if (d.app !== 'arcanjo-gym') fail('app', 'não é um backup do Arcanjo Gym');
  if (d.version !== 1) fail('version', 'versão de backup não suportada');

  const exercises = arr(d.exercises, 'exercises', LIMITS.exercises).map((e, i) => exercise(e, `exercises[${i}]`));
  uniqueIds(exercises, 'exercises');
  const exerciseIds = new Set(exercises.map((e) => e.id!));

  const workouts = arr(d.workouts, 'workouts', LIMITS.workouts).map((w, i) =>
    workout(w, `workouts[${i}]`, exerciseIds),
  );
  uniqueIds(workouts, 'workouts');

  const sessions = arr(d.sessions, 'sessions', LIMITS.sessions).map((s, i) => session(s, `sessions[${i}]`));
  uniqueIds(sessions, 'sessions');
  const days = new Set<string>();
  sessions.forEach((s, i) => {
    const k = `${s.workoutId}|${s.date}`;
    if (days.has(k)) fail(`sessions[${i}]`, `treino ${s.workoutId} registrado duas vezes em ${s.date}`);
    days.add(k);
  });

  return { exercises, workouts, sessions };
}

/** Ajusta um valor digitado às mesmas regras da validação (≥ 0, limite, inteiro em séries/reps). */
export function clampField(field: 'sets' | 'reps' | 'weight' | 'minutes' | 'distance', value: number) {
  const max = {
    sets: LIMITS.setsPerExercise,
    reps: LIMITS.reps,
    weight: LIMITS.weightKg,
    minutes: LIMITS.minutes,
    distance: LIMITS.distanceKm,
  }[field];
  if (!Number.isFinite(value) || value < 0) return 0;
  const n = Math.min(value, max);
  return field === 'sets' || field === 'reps' ? Math.round(n) : n;
}
