import Dexie, { type Table } from 'dexie';
import { SEED_EXERCISES } from './seed';
import { validateBackup } from './backup';

// ---------- Modelos ----------

export interface Exercise {
  id?: number;
  name: string;
  group: string;
  custom: boolean; // true = criado pelo usuário
}

export const CARDIO_GROUP = 'Cardio';

/**
 * Cardio: exercícios do grupo "Cardio" usam minutos/km em vez de séries/reps/kg.
 * Nesses itens sets/reps/weight ficam 0, então não entram no volume de musculação.
 */
export interface CardioFields {
  cardio?: boolean;
  minutes?: number;
  distance?: number; // km
}

/** Exercício dentro de um treino, com a configuração planejada. */
export interface WorkoutItem extends CardioFields {
  uid: string;
  exerciseId: number;
  sets: number;
  reps: number;
  weight: number; // kg
}

export interface Workout {
  id?: number;
  name: string;
  weekdays: number[]; // 0 = domingo ... 6 = sábado
  items: WorkoutItem[];
  createdAt: number;
}

/** Uma série efetuada. reps = 0 significa série ainda não feita (não conta no volume). */
export interface SetLog {
  weight: number; // kg
  reps: number;
}

/**
 * Um exercício dentro de um registro de treino.
 * - sets/reps/weight: o PLANEJADO naquele dia (cópia do treino).
 * - setLogs: o EFETUADO, série a série (musculação).
 * - minutes/distance: o efetuado no cardio.
 */
export interface SessionEntry extends CardioFields {
  exerciseId: number;
  exerciseName: string;
  sets: number;
  reps: number;
  weight: number;
  setLogs?: SetLog[];
}

/** Um treino realizado em uma data (um "check" na planilha). */
export interface Session {
  id?: number;
  workoutId: number;
  workoutName: string;
  date: string; // YYYY-MM-DD (horário local)
  entries: SessionEntry[];
  /** false = treino em andamento (séries sendo registradas). Ausente = finalizado. */
  finished?: boolean;
}

/** Converte registros antigos (séries × reps × kg) em séries individuais. */
export function normalizeEntry(e: SessionEntry): SessionEntry {
  if (e.cardio || e.setLogs) return e;
  return { ...e, setLogs: Array.from({ length: e.sets }, () => ({ weight: e.weight, reps: e.reps })) };
}

// ---------- Banco (IndexedDB) ----------

class GymDB extends Dexie {
  exercises!: Table<Exercise, number>;
  workouts!: Table<Workout, number>;
  sessions!: Table<Session, number>;

  constructor() {
    super('arcanjo_gym');
    this.version(1).stores({
      exercises: '++id, name, group',
      workouts: '++id, name',
      sessions: '++id, workoutId, date, [workoutId+date]',
    });
    // v2: séries individuais (setLogs) — converte os registros existentes
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('sessions')
          .toCollection()
          .modify((s: Session) => {
            s.entries = s.entries.map(normalizeEntry);
          }),
      );
    this.on('populate', (tx) => {
      tx.table('exercises').bulkAdd(SEED_EXERCISES.map((e) => ({ ...e, custom: false })));
    });
  }
}

export const db = new GymDB();

// ---------- Ações ----------

/**
 * Monta (sem salvar) um registro do treino na data a partir do planejado.
 * filled = false: séries com a carga planejada e reps vazias (para registrar no treino).
 * filled = true: séries já preenchidas como planejado (marcação rápida).
 */
export async function buildSession(workoutId: number, date: string, filled = false): Promise<Session> {
  const workout = await db.workouts.get(workoutId);
  if (!workout) throw new Error('Treino não encontrado');
  const exercises = await db.exercises.bulkGet(workout.items.map((i) => i.exerciseId));
  return {
    workoutId,
    workoutName: workout.name,
    date,
    entries: workout.items.map((item, idx) => ({
      exerciseId: item.exerciseId,
      exerciseName: exercises[idx]?.name ?? 'Exercício removido',
      sets: item.sets,
      reps: item.reps,
      weight: item.weight,
      ...(item.cardio
        ? { cardio: true, minutes: item.minutes ?? 0, distance: item.distance ?? 0 } // cardio já vem como planejado
        : {
            setLogs: Array.from({ length: Math.max(1, item.sets) }, () => ({
              weight: item.weight,
              reps: filled ? item.reps : 0,
            })),
          }),
    })),
    finished: filled ? undefined : false,
  };
}

/** Marcação rápida (checklist): registra o treino com os valores planejados. */
export async function completeWorkout(workoutId: number, date: string): Promise<number> {
  return db.transaction('rw', db.workouts, db.exercises, db.sessions, async () => {
    const existing = await db.sessions.where('[workoutId+date]').equals([workoutId, date]).first();
    if (existing?.id) return existing.id;
    return db.sessions.add(await buildSession(workoutId, date, true));
  });
}

export type PrevEntry = SessionEntry & { date: string };

/**
 * Última execução de cada exercício ANTES do registro informado
 * (datas anteriores, ou mesma data com registro mais antigo).
 */
export async function previousEntriesFor(date: string, sessionId?: number) {
  // escopo anual: só compara com registros do mesmo ano
  const list = await db.sessions.where('date').between(`${date.slice(0, 4)}-01-01`, date, true, true).toArray();
  list.sort((a, b) => a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0));
  const map = new Map<number, PrevEntry>();
  for (const s of list) {
    if (s.date === date && sessionId !== undefined && (s.id ?? 0) >= sessionId) continue;
    for (const e of s.entries) map.set(e.exerciseId, { ...e, date: s.date });
  }
  return map;
}

export async function uncompleteWorkout(workoutId: number, date: string) {
  await db.sessions.where('[workoutId+date]').equals([workoutId, date]).delete();
}

/** Salva as cargas realmente usadas na sessão; opcionalmente atualiza o treino (progressão). */
export async function saveSession(session: Session, updateWorkout: boolean) {
  return db.transaction('rw', db.sessions, db.workouts, async () => {
    if (session.id === undefined) {
      // evita registro duplicado do mesmo treino no mesmo dia
      const existing = await db.sessions.where('[workoutId+date]').equals([session.workoutId, session.date]).first();
      if (existing) session = { ...session, id: existing.id };
    }
    const id = await db.sessions.put(session);
    if (!updateWorkout) return id;
    const workout = await db.workouts.get(session.workoutId);
    if (!workout) return id;
    // Progressão do planejado: carga = maior carga efetuada; cardio = tempo/distância efetuados
    const byExercise = new Map(session.entries.map((e) => [e.exerciseId, e]));
    workout.items = workout.items.map((item) => {
      const e = byExercise.get(item.exerciseId);
      if (!e) return item;
      if (e.cardio) return e.minutes ? { ...item, minutes: e.minutes, distance: e.distance } : item;
      const top = Math.max(0, ...(e.setLogs ?? []).filter((x) => x.reps > 0).map((x) => x.weight));
      return top > item.weight ? { ...item, weight: top } : item;
    });
    await db.workouts.put(workout);
    return id;
  });
}

// ---------- Escopo anual ----------

export const currentYear = () => new Date().getFullYear();

/** Registros de treino do ano informado (o app só trabalha com o ano atual). */
export const yearSessions = (year: number) => db.sessions.where('date').startsWith(`${year}-`).toArray();

/** Registros de anos anteriores (ficam guardados, mas fora das telas e cálculos). */
export const olderSessions = (year: number) => db.sessions.where('date').below(`${year}-01-01`);

export async function workoutsUsingExercise(exerciseId: number) {
  const all = await db.workouts.toArray();
  return all.filter((w) => w.items.some((i) => i.exerciseId === exerciseId));
}

// ---------- Backup ----------

export interface BackupFile {
  app: 'arcanjo-gym';
  version: 1;
  exportedAt: string;
  exercises: Exercise[];
  workouts: Workout[];
  sessions: Session[];
}

export async function exportData(): Promise<BackupFile> {
  return {
    app: 'arcanjo-gym',
    version: 1,
    exportedAt: new Date().toISOString(),
    exercises: await db.exercises.toArray(),
    workouts: await db.workouts.toArray(),
    sessions: await db.sessions.toArray(),
  };
}

/**
 * Importa um backup, SUBSTITUINDO todos os dados.
 * O arquivo é validado por inteiro antes de qualquer alteração (ver src/backup.ts);
 * se algo for inválido, lança erro e o banco fica intacto.
 */
export async function importData(data: unknown) {
  const clean = validateBackup(data);
  await db.transaction('rw', db.exercises, db.workouts, db.sessions, async () => {
    await Promise.all([db.exercises.clear(), db.workouts.clear(), db.sessions.clear()]);
    await db.exercises.bulkAdd(clean.exercises);
    await db.workouts.bulkAdd(clean.workouts);
    await db.sessions.bulkAdd(clean.sessions.map((x) => ({ ...x, entries: x.entries.map(normalizeEntry) })));
  });
}

export async function resetAll() {
  await db.delete();
  location.reload();
}
