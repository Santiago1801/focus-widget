import type { DayKey } from './day';

export interface Task {
  id: string;
  title: string;
  goalId: string | null;
  createdDay: DayKey;
  doneDay: DayKey | null;
  /** Planned length, if it has one. */
  minutes: number | null;
  /** Time focused on it. */
  spentMs: number;
  /** Time its goal received when it was ticked, to take it back if the tick is undone. */
  addedMs: number;
}

export const TASK_MINUTES = [1, 720] as const;

/** What is left of the planned length. A task without one plans nothing. */
export const plannedMs = (t: Task) => (t.doneDay === null && t.minutes !== null ? Math.max(0, t.minutes * 60_000 - t.spentMs) : 0);

/** A task ticked without ever using the timer, such as a meeting, took its planned length. */
export const untimedMs = (t: Task) => (t.spentMs === 0 && t.minutes !== null ? t.minutes * 60_000 : 0);

export const isTitleValid = (title: string) => title.trim().length > 0 && title.trim().length <= 120;

/** Today's list: what was finished today plus what is pending, including earlier days if they carry over. */
export function tasksFor(tasks: readonly Task[], today: DayKey, carryOver: boolean): Task[] {
  return tasks.filter((t) => (t.doneDay === null ? carryOver || t.createdDay >= today : t.doneDay === today));
}
