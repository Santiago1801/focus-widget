import type { AttentionLevel } from '../domain/attention';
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
  plannedToday: boolean;
  /** Monday to Sunday of the current week. */
  week: { planned: boolean; met: boolean }[];
}

/** Everything the windows need to draw themselves. */
export interface Snapshot {
  today: DayKey;
  settings: Settings;
  timer: {
    phase: Phase;
    elapsedMs: number;
    durationMs: number;
    running: boolean;
    pauseReason: PauseReason | null;
    longBreak: boolean;
    taskId: string | null;
    title: string | null;
    goalId: string | null;
  };
  posture: { level: AttentionLevel; sittingMs: number; dueInMs: number | null; upMs: number | null };
  /** A break or a next-task question that nobody has responded to yet. */
  notice: AttentionLevel;
  /** Something needs a response from the center of the screen. */
  centered: boolean;
  tasks: TaskView[];
  goals: GoalView[];
  accessories: Accessory[];
  reward: { id: Accessory; days: number } | null;
}
