import { addDays, weekday, type DayKey } from './day';

/** Seven flags, Monday first. */
export type Weekdays = boolean[];

export interface Goal {
  id: string;
  name: string;
  minutes: number;
  /** Own focus length, or null for the global one. */
  focusMin: number | null;
  /** Planned days by date of change, oldest first, so edits never rewrite past streaks. */
  schedule: { from: DayKey; days: Weekdays }[];
}

export interface DayProgress {
  ms: number;
  /** Stays true once reached, even if the goal's minutes change later. */
  met: boolean;
}
export type GoalProgress = Record<DayKey, DayProgress>;

export interface GoalInput {
  name: string;
  minutes: number;
  focusMin: number | null;
  days: Weekdays;
}
export type GoalErrors = Partial<Record<'name' | 'minutes' | 'days', true>>;

export function validateGoal(g: GoalInput): GoalErrors {
  const errors: GoalErrors = {};
  if (!g.name.trim() || g.name.trim().length > 60) errors.name = true;
  if (!Number.isInteger(g.minutes) || g.minutes < 5 || g.minutes > 720) errors.minutes = true;
  if (g.days.length !== 7 || !g.days.some(Boolean)) errors.days = true;
  return errors;
}

export const currentDays = (g: Goal): Weekdays => g.schedule.at(-1)!.days;

export function createGoal(id: string, input: GoalInput, today: DayKey): Goal {
  return {
    id,
    name: input.name.trim(),
    minutes: input.minutes,
    focusMin: input.focusMin,
    schedule: [{ from: today, days: input.days }],
  };
}

export function editGoal(goal: Goal, input: GoalInput, today: DayKey): Goal {
  const same = currentDays(goal).every((d, i) => d === input.days[i]);
  const schedule = same
    ? goal.schedule
    : [...goal.schedule.filter((s) => s.from !== today), { from: today, days: input.days }];
  return { ...goal, name: input.name.trim(), minutes: input.minutes, focusMin: input.focusMin, schedule };
}

export function isPlanned(goal: Goal, day: DayKey): boolean {
  const active = goal.schedule.findLast((s) => s.from <= day);
  return active?.days[weekday(day)] ?? false;
}

export function addProgress(goal: Goal, before: DayProgress | undefined, ms: number): DayProgress {
  const total = (before?.ms ?? 0) + ms;
  return { ms: total, met: (before?.met ?? false) || total >= goal.minutes * 60_000 };
}

/** Takes back time that was added by mistake. */
export function removeProgress(goal: Goal, before: DayProgress | undefined, ms: number): DayProgress {
  const total = Math.max(0, (before?.ms ?? 0) - ms);
  return { ms: total, met: total >= goal.minutes * 60_000 };
}

/** How much of the day's goal was reached, from 0 to 100. Only a met day gets to 100. */
export function dayPercent(goal: Goal, progress: DayProgress | undefined): number {
  if (!progress) return 0;
  if (progress.met) return 100;
  return Math.min(99, Math.floor((progress.ms / (goal.minutes * 60_000)) * 100));
}

/** Planned days met in a row. Today only adds: until it ends, it cannot break the streak. */
export function streak(goal: Goal, progress: GoalProgress, today: DayKey): number {
  const first = goal.schedule[0]!.from;
  let count = isPlanned(goal, today) && progress[today]?.met ? 1 : 0;
  for (let day = addDays(today, -1); day >= first; day = addDays(day, -1)) {
    if (!isPlanned(goal, day)) continue;
    if (!progress[day]?.met) break;
    count++;
  }
  return count;
}

export const ACCESSORIES = [
  { id: 'hat', days: 7 },
  { id: 'scarf', days: 21 },
  { id: 'glasses', days: 30 },
] as const;
export type Accessory = (typeof ACCESSORIES)[number]['id'];

/** Accessories are kept once earned, even if the streak is lost. */
export function earned(owned: readonly Accessory[], bestStreak: number): Accessory[] {
  return ACCESSORIES.filter((a) => owned.includes(a.id) || bestStreak >= a.days).map((a) => a.id);
}

export function nextReward(owned: readonly Accessory[]): (typeof ACCESSORIES)[number] | null {
  return ACCESSORIES.find((a) => !owned.includes(a.id)) ?? null;
}
