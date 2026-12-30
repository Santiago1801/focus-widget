import type { DayKey } from '../domain/day';
import type { Accessory, Weekdays } from '../domain/goals';
import type { Settings } from '../domain/settings';
import type { PauseReason, Phase } from '../domain/timer';

export interface TaskView {
  id: string;
  title: string;
  goalId: string | null;
  goalName: string | null;
  done: boolean;
  minutes: number | null;
  /** Time focused on it, on any day. */
  spentMs: number;
  /** It was written on an earlier day. */
  carried: boolean;
}

export interface GoalView {
  id: string;
  name: string;
  minutes: number;
  focusMin: number | null;
  days: Weekdays;
  streak: number;
  todayMs: number;
  /** Today's time to focus on the goal itself, without what its pending tasks will take. */
  leftMs: number;
  /** Today's time planned in its pending tasks. */
  inTasksMs: number;
  plannedToday: boolean;
  /** Monday to Sunday of the current week. */
  week: { planned: boolean; met: boolean; percent: number }[];
}

/** Everything the windows need to draw themselves. */
export interface Snapshot {
  today: DayKey;
  settings: Settings;
  timer: {
    phase: Phase;
    elapsedMs: number;
    /** Zero when focus has no end. */
    durationMs: number;
    running: boolean;
    pauseReason: PauseReason | null;
    longBreak: boolean;
    /** Until the next automatic break, if one is coming. */
    breakInMs: number | null;
    /** What a break or going away paused. */
    held: string | null;
    taskId: string | null;
    title: string | null;
    goalId: string | null;
  };
  posture: { alert: boolean; sittingMs: number; dueInMs: number | null; upMs: number | null; working: boolean };
  /** Something ended, and the person has not responded to what comes next. */
  notice: boolean;
  /** Something needs a response from the center of the screen. */
  centered: boolean;
  tasks: TaskView[];
  goals: GoalView[];
  accessories: Accessory[];
  reward: { id: Accessory; days: number } | null;
}
