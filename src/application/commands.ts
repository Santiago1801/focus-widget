import type { GoalErrors, GoalInput } from '../domain/goals';
import { TASK_MINUTES } from '../domain/tasks';

export type SimpleAction = 'pause' | 'resume' | 'finishTask' | 'startBreak' | 'skipBreak' | 'standUp' | 'workStanding' | 'snooze' | 'seen' | 'cancel' | 'sitDown' | 'takeBreak' | 'leave' | 'back';

export type Command =
  | { type: SimpleAction }
  | { type: 'startTask' | 'startGoal'; id: string }
  | { type: 'addTask'; title: string; goalId: string | null; minutes?: number | null }
  | { type: 'toggleTask' | 'deleteTask' | 'deleteGoal'; id: string }
  | { type: 'addGoal'; goal: GoalInput }
  | { type: 'editGoal'; id: string; goal: GoalInput }
  | { type: 'setSettings'; patch: Record<string, unknown> };

export type CommandResult = { ok: true } | { ok: false; errors?: GoalErrors };

const SIMPLE: string[] = ['pause', 'resume', 'finishTask', 'startBreak', 'skipBreak', 'standUp', 'workStanding', 'snooze', 'seen', 'cancel', 'sitDown', 'takeBreak', 'leave', 'back'] satisfies SimpleAction[];
const WITH_ID = ['startTask', 'startGoal', 'toggleTask', 'deleteTask', 'deleteGoal'];

function parseGoal(v: unknown): GoalInput | null {
  if (typeof v !== 'object' || v === null) return null;
  const g = v as Record<string, unknown>;
  if (typeof g.name !== 'string' || typeof g.minutes !== 'number' || !Array.isArray(g.days)) return null;
  const own = g.focusMin;
  if (own !== null && !(typeof own === 'number' && Number.isInteger(own) && own >= 1 && own <= 180)) return null;
  return { name: g.name, minutes: g.minutes, focusMin: own as number | null, days: g.days.map((d) => d === true) };
}

/** Messages come from the windows, so their shape is checked before use. */
export function parseCommand(v: unknown): Command | null {
  if (typeof v !== 'object' || v === null) return null;
  const c = v as Record<string, unknown>;
  const type = c.type;
  if (typeof type !== 'string') return null;
  if (SIMPLE.includes(type)) return { type } as Command;
  if (WITH_ID.includes(type)) return typeof c.id === 'string' ? ({ type, id: c.id } as Command) : null;
  if (type === 'addTask') {
    if (typeof c.title !== 'string' || !(c.goalId === null || typeof c.goalId === 'string')) return null;
    const minutes = c.minutes ?? null;
    const [min, max] = TASK_MINUTES;
    if (minutes !== null && !(typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= min && minutes <= max)) return null;
    return { type, title: c.title, goalId: c.goalId, minutes };
  }
  if (type === 'addGoal' || type === 'editGoal') {
    const goal = parseGoal(c.goal);
    if (!goal) return null;
    if (type === 'addGoal') return { type, goal };
    return typeof c.id === 'string' ? { type, id: c.id, goal } : null;
  }
  if (type === 'setSettings' && typeof c.patch === 'object' && c.patch !== null) {
    return { type, patch: c.patch as Record<string, unknown> };
  }
  return null;
}
