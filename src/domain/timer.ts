export type Phase = 'choosing' | 'focus' | 'breakReady' | 'break' | 'away';
export type PauseReason = 'user' | 'sleep' | 'standing' | 'restored' | 'break';

export interface Timer {
  phase: Phase;
  taskId: string | null;
  goalId: string | null;
  /** Zero when focus has no end: it counts up until the person stops it. */
  durationMs: number;
  elapsedMs: number;
  /** Instant up to which running time is already counted. Null while stopped. */
  countedTo: number | null;
  pauseReason: PauseReason | null;
  longBreak: boolean;
  /** Focus sessions completed since the last long break. */
  rounds: number;
  /** For focus without an end: how much time it will have when a break is due. */
  breakAtMs: number | null;
  /** The focus that a break or going away paused, to go on with it afterwards. */
  held: Timer | null;
}

/** A silent gap longer than this between ticks means the computer was asleep. */
export const GAP_MS = 60_000;

export const IDLE_TIMER: Timer = {
  phase: 'choosing',
  taskId: null,
  goalId: null,
  durationMs: 0,
  elapsedMs: 0,
  countedTo: null,
  pauseReason: null,
  longBreak: false,
  rounds: 0,
  breakAtMs: null,
  held: null,
};

export interface BreakRules {
  shortBreakMin: number;
  longBreakMin: number;
  longBreakEvery: number;
  autoBreak: boolean;
}

export interface TickResult {
  timer: Timer;
  /** Focused time to credit to the goal. */
  focused: { from: number; to: number } | null;
  event: 'focusEnded' | 'breakEnded' | null;
}

const MIN = 60_000;

export function startFocus(
  timer: Timer,
  now: number,
  target: { taskId: string | null; goalId: string | null; minutes: number; elapsedMs?: number; breakAfterMin?: number },
): Timer {
  const elapsedMs = target.elapsedMs ?? 0;
  return {
    ...IDLE_TIMER,
    phase: 'focus',
    taskId: target.taskId,
    goalId: target.goalId,
    durationMs: target.minutes * MIN,
    elapsedMs,
    breakAtMs: target.breakAfterMin ? elapsedMs + target.breakAfterMin * MIN : null,
    countedTo: now,
    rounds: timer.rounds,
  };
}

export function pause(timer: Timer, reason: PauseReason): Timer {
  if (timer.phase !== 'focus' || timer.countedTo === null) return timer;
  return { ...timer, countedTo: null, pauseReason: reason };
}

/** Standing was cut short by a sleep or a restart, so that is no longer why focus is paused. */
export function noLongerStanding(timer: Timer, reason: PauseReason): Timer {
  return timer.pauseReason === 'standing' ? { ...timer, pauseReason: reason } : timer;
}

export function resume(timer: Timer, now: number): Timer {
  if (timer.phase !== 'focus' || timer.countedTo !== null) return timer;
  return { ...timer, countedTo: now, pauseReason: null };
}

export function toChoosing(timer: Timer): Timer {
  return { ...IDLE_TIMER, rounds: timer.rounds };
}

/** The person left the computer. Being away is a rest, so the count of sessions starts over. */
export function leave(timer: Timer, now: number): Timer {
  const held = timer.phase === 'focus' ? pause(timer, 'break') : timer.held;
  return { ...IDLE_TIMER, phase: 'away', taskId: timer.taskId, goalId: timer.goalId, countedTo: now, held };
}

/** The break is over: back to what it paused, or to choosing if nothing was. */
export function afterBreak(timer: Timer): Timer {
  return timer.held ? { ...timer.held, rounds: timer.rounds } : toChoosing(timer);
}

export function startBreak(timer: Timer, now: number, rules: BreakRules): Timer {
  const longBreak = timer.rounds >= rules.longBreakEvery;
  return {
    ...IDLE_TIMER,
    phase: 'break',
    taskId: timer.taskId,
    goalId: timer.goalId,
    durationMs: (longBreak ? rules.longBreakMin : rules.shortBreakMin) * MIN,
    countedTo: now,
    longBreak,
    rounds: longBreak ? 0 : timer.rounds,
    held: timer.held,
  };
}

export function tick(timer: Timer, now: number, rules: BreakRules): TickResult {
  const none: TickResult = { timer, focused: null, event: null };
  if (timer.countedTo === null) return none;
  // The clock was moved back: carry on from the new time.
  if (now < timer.countedTo) return { ...none, timer: { ...timer, countedTo: now } };

  const passed = now - timer.countedTo;
  if (timer.phase === 'break') {
    const elapsedMs = timer.elapsedMs + passed;
    if (elapsedMs >= timer.durationMs) return { timer: afterBreak(timer), focused: null, event: 'breakEnded' };
    return { ...none, timer: { ...timer, elapsedMs, countedTo: now } };
  }
  // How long the person has been away, also while the computer sleeps.
  if (timer.phase === 'away') return { ...none, timer: { ...timer, elapsedMs: timer.elapsedMs + passed, countedTo: now } };
  if (timer.phase !== 'focus') return none;

  if (passed > GAP_MS) return { ...none, timer: pause(timer, 'sleep') };

  const endMs = timer.durationMs || (timer.breakAtMs ?? Infinity);
  const step = Math.min(passed, endMs - timer.elapsedMs);
  const focused = step > 0 ? { from: timer.countedTo, to: timer.countedTo + step } : null;
  const elapsedMs = timer.elapsedMs + step;
  if (elapsedMs < endMs) {
    return { timer: { ...timer, elapsedMs, countedTo: now }, focused, event: null };
  }
  const done: Timer = { ...timer, elapsedMs, countedTo: null, rounds: timer.rounds + 1 };
  const next: Timer = rules.autoBreak ? startBreak(done, now, rules) : { ...done, phase: 'breakReady' };
  return { timer: next, focused, event: 'focusEnded' };
}

/** After a restart, focus stays paused where it was; a break keeps following the clock. */
export function restore(timer: Timer): Timer {
  return noLongerStanding(pause(timer, 'restored'), 'restored');
}
