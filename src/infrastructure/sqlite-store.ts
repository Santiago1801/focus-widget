import { DatabaseSync } from 'node:sqlite';
import type { Docs, Store } from '../application/ports';
import type { DayProgress, Goal, GoalProgress } from '../domain/goals';
import type { Task } from '../domain/tasks';

/** Each entry upgrades the database by one version. Never edit an entry that has shipped. */
const MIGRATIONS = [
  `CREATE TABLE goals (id TEXT PRIMARY KEY, name TEXT NOT NULL, minutes INTEGER NOT NULL, focus_min INTEGER, schedule TEXT NOT NULL) STRICT;
   CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
     created_day TEXT NOT NULL, done_day TEXT) STRICT;
   CREATE TABLE progress (goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE, day TEXT NOT NULL,
     ms INTEGER NOT NULL, met INTEGER NOT NULL, PRIMARY KEY (goal_id, day)) STRICT;
   CREATE TABLE docs (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;`,
  `ALTER TABLE tasks ADD COLUMN minutes INTEGER;
   ALTER TABLE tasks ADD COLUMN spent_ms INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE tasks ADD COLUMN added_ms INTEGER NOT NULL DEFAULT 0;`,
];

export class SqliteStore implements Store {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    // Another program, such as a backup, may hold the file for a moment.
    this.db = new DatabaseSync(path, { timeout: 1000 });
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;');
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version > MIGRATIONS.length) throw new Error('This data was saved by a newer version of the app.');
    MIGRATIONS.slice(version).forEach((sql, i) => {
      this.atomic(() => this.db.exec(`${sql} PRAGMA user_version = ${version + i + 1};`));
    });
  }

  goals(): Goal[] {
    return this.db.prepare('SELECT * FROM goals ORDER BY rowid').all().map((r) => ({
      id: r.id as string,
      name: r.name as string,
      minutes: r.minutes as number,
      focusMin: r.focus_min as number | null,
      schedule: JSON.parse(r.schedule as string),
    }));
  }

  tasks(): Task[] {
    return this.db.prepare('SELECT * FROM tasks ORDER BY rowid').all().map((r) => ({
      id: r.id as string,
      title: r.title as string,
      goalId: r.goal_id as string | null,
      createdDay: r.created_day as string,
      doneDay: r.done_day as string | null,
      minutes: r.minutes as number | null,
      spentMs: r.spent_ms as number,
      addedMs: r.added_ms as number,
    }));
  }

  progress(): Record<string, GoalProgress> {
    const out: Record<string, GoalProgress> = {};
    for (const r of this.db.prepare('SELECT * FROM progress').all()) {
      (out[r.goal_id as string] ??= {})[r.day as string] = { ms: r.ms as number, met: r.met === 1 };
    }
    return out;
  }

  doc<K extends keyof Docs>(key: K): Docs[K] | null {
    const row = this.db.prepare('SELECT value FROM docs WHERE key = ?').get(key);
    return row ? (JSON.parse(row.value as string) as Docs[K]) : null;
  }

  saveGoal(g: Goal): void {
    this.db
      .prepare(
        `INSERT INTO goals (id, name, minutes, focus_min, schedule) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, minutes = excluded.minutes,
           focus_min = excluded.focus_min, schedule = excluded.schedule`,
      )
      .run(g.id, g.name, g.minutes, g.focusMin, JSON.stringify(g.schedule));
  }

  deleteGoal(id: string): void {
    this.db.prepare('DELETE FROM goals WHERE id = ?').run(id);
  }

  saveTask(t: Task): void {
    this.db
      .prepare(
        `INSERT INTO tasks (id, title, goal_id, created_day, done_day, minutes, spent_ms, added_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, goal_id = excluded.goal_id, done_day = excluded.done_day,
           minutes = excluded.minutes, spent_ms = excluded.spent_ms, added_ms = excluded.added_ms`,
      )
      .run(t.id, t.title, t.goalId, t.createdDay, t.doneDay, t.minutes, Math.round(t.spentMs), Math.round(t.addedMs));
  }

  deleteTask(id: string): void {
    this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  }

  saveProgress(goalId: string, day: string, p: DayProgress): void {
    this.db
      .prepare(
        `INSERT INTO progress (goal_id, day, ms, met) VALUES (?, ?, ?, ?)
         ON CONFLICT(goal_id, day) DO UPDATE SET ms = excluded.ms, met = excluded.met`,
      )
      .run(goalId, day, Math.round(p.ms), p.met ? 1 : 0);
  }

  saveDoc<K extends keyof Docs>(key: K, value: Docs[K]): void {
    this.db
      .prepare('INSERT INTO docs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value));
  }

  atomic(work: () => void): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      work();
      this.db.exec('COMMIT');
    } catch (error) {
      // A full disk makes SQLite roll back on its own.
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }
}
