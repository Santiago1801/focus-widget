import type { DayKey } from '../domain/day';
import type { Accessory, DayProgress, Goal, GoalProgress } from '../domain/goals';
import type { Placement } from '../domain/placement';
import type { Posture } from '../domain/posture';
import type { Settings } from '../domain/settings';
import type { Task } from '../domain/tasks';
import type { Timer } from '../domain/timer';

/** Small values saved whole. */
export interface Docs {
  settings: Settings;
  timer: Timer;
  posture: Posture;
  accessories: Accessory[];
  placement: Placement;
}

export interface Store {
  goals(): Goal[];
  tasks(): Task[];
  progress(): Record<string, GoalProgress>;
  doc<K extends keyof Docs>(key: K): Docs[K] | null;
  saveGoal(goal: Goal): void;
  deleteGoal(id: string): void;
  saveTask(task: Task): void;
  deleteTask(id: string): void;
  saveProgress(goalId: string, day: DayKey, progress: DayProgress): void;
  saveDoc<K extends keyof Docs>(key: K, value: Docs[K]): void;
  /** Runs all writes or none. */
  atomic(work: () => void): void;
}

export interface Ports {
  store: Store;
  now(): number;
  /** Time since the last keyboard or mouse input. */
  idleMs(): number;
  newId(): string;
}
