import type { DayKey } from './day';

export interface Task {
  id: string;
  title: string;
  goalId: string | null;
  createdDay: DayKey;
  doneDay: DayKey | null;
}

export const isTitleValid = (title: string) => title.trim().length > 0 && title.trim().length <= 120;

/** Today's list: what was finished today plus what is pending, including earlier days if they carry over. */
export function tasksFor(tasks: readonly Task[], today: DayKey, carryOver: boolean): Task[] {
  return tasks.filter((t) => (t.doneDay === null ? carryOver || t.createdDay >= today : t.doneDay === today));
}
