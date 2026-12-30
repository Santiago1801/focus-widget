import { describe, expect, it } from 'vitest';
import { addDays, splitByDay, weekday } from '../../src/domain/day';
import { DEFAULT_SETTINGS as S, mergeSettings } from '../../src/domain/settings';
import { IDLE_TIMER, pause, restore, resume, startFocus, tick, type Timer } from '../../src/domain/timer';
import { advance, isAlerting, sitDown, snooze, standUp, wake, type Posture } from '../../src/domain/posture';
import { addProgress, createGoal, dayPercent, earned, editGoal, nextReward, streak, validateGoal, type GoalProgress } from '../../src/domain/goals';
import { tasksFor } from '../../src/domain/tasks';
import { cardRect, centered, settle, stageBounds } from '../../src/domain/placement';

const MIN = 60_000;
const at = (s: string) => new Date(s).getTime();
const T0 = at('2026-12-28T10:00:00');
const all = [true, true, true, true, true, true, true];

function run(timer: Timer, from: number, ms: number, rules = S) {
  let focused = 0;
  const events: string[] = [];
  for (let t = from + 1000; t <= from + ms; t += 1000) {
    const r = tick(timer, t, rules);
    timer = r.timer;
    if (r.focused) focused += r.focused.to - r.focused.from;
    if (r.event) events.push(r.event);
  }
  return { timer, focused, events };
}

describe('days', () => {
  it('splits time at midnight', () => {
    expect(splitByDay(at('2026-12-28T23:50:00'), at('2026-12-29T00:15:00'))).toEqual([
      { day: '2026-12-28', ms: 10 * MIN },
      { day: '2026-12-29', ms: 15 * MIN },
    ]);
  });
  it('steps over daylight saving changes without skipping or repeating a day', () => {
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-02', -1)).toBe('2026-11-01');
    const long = splitByDay(at('2026-11-01T00:00:00'), at('2026-11-02T00:00:00'));
    expect(long).toEqual([{ day: '2026-11-01', ms: 25 * 60 * MIN }]);
  });
  it('starts the week on Monday', () => {
    expect(weekday('2026-12-28')).toBe(0);
    expect(weekday('2026-12-27')).toBe(6);
  });
});

describe('timer', () => {
  const focus = startFocus(IDLE_TIMER, T0, { taskId: 't', goalId: 'g', minutes: 25 });

  it('credits exactly the focus length, then starts the break by itself', () => {
    const r = run(focus, T0, 25 * MIN);
    expect(r).toMatchObject({ focused: 25 * MIN, events: ['focusEnded'], timer: { phase: 'break', durationMs: 5 * MIN } });
  });
  it('waits for the person when automatic breaks are off', () => {
    expect(run(focus, T0, 25 * MIN, { ...S, autoBreak: false }).timer).toMatchObject({ phase: 'breakReady', countedTo: null });
  });
  it('asks for the next task when the break ends', () => {
    const r = run(focus, T0, 30 * MIN);
    expect(r.events).toEqual(['focusEnded', 'breakEnded']);
    expect(r.timer.phase).toBe('choosing');
  });
  it('gives a long break after the configured rounds and restarts the count', () => {
    const r = run({ ...focus, rounds: 3 }, T0, 25 * MIN);
    expect(r.timer).toMatchObject({ longBreak: true, durationMs: 15 * MIN, rounds: 0 });
  });
  it('does not count paused time', () => {
    const half = run(focus, T0, 10 * MIN).timer;
    const later = T0 + 40 * MIN;
    const again = resume(pause(half, 'user'), later);
    expect(tick(again, later + 1000, S).timer.elapsedMs).toBe(10 * MIN + 1000);
  });
  it('pauses without crediting when a silent gap shows the computer slept', () => {
    const r = tick(run(focus, T0, 10 * MIN).timer, T0 + 130 * MIN, S);
    expect(r.focused).toBeNull();
    expect(r.timer).toMatchObject({ elapsedMs: 10 * MIN, countedTo: null, pauseReason: 'sleep' });
  });
  it('survives the clock being moved back', () => {
    const r = tick(run(focus, T0, 10 * MIN).timer, T0 - 60 * MIN, S);
    expect(r.focused).toBeNull();
    expect(tick(r.timer, T0 - 60 * MIN + 1000, S).timer.elapsedMs).toBe(10 * MIN + 1000);
  });
  it('ends a break that ran out while asleep', () => {
    const rest = run(focus, T0, 26 * MIN).timer;
    expect(tick(rest, T0 + 300 * MIN, S)).toMatchObject({ event: 'breakEnded', timer: { phase: 'choosing' } });
  });
  it('comes back paused after a restart', () => {
    expect(restore(run(focus, T0, 3 * MIN).timer)).toMatchObject({ elapsedMs: 3 * MIN, countedTo: null, pauseReason: 'restored' });
  });
});

describe('back care', () => {
  const step = (p: Posture, now: number, idle = 0, rest = null as null | { start: number; end: number }) => advance(p, now, idle, S, rest);
  const alerted = step(sitDown(T0), T0 + 45 * MIN).posture;

  it('alerts after the sitting time', () => {
    expect(step(sitDown(T0), T0 + 45 * MIN - 1).event).toBeNull();
    expect(step(sitDown(T0), T0 + 45 * MIN).event).toBe('alert');
    expect([sitDown(T0), alerted, standUp(T0, S)].map(isAlerting)).toEqual([false, true, false]);
  });
  it('comes back after being postponed 5 minutes', () => {
    const p = snooze(alerted, T0 + 48 * MIN);
    expect(isAlerting(p)).toBe(false);
    expect(step(p, T0 + 53 * MIN - 1).event).toBeNull();
    const again = step(p, T0 + 53 * MIN);
    expect(again.event).toBe('alert');
    expect(isAlerting(again.posture)).toBe(true);
  });
  it('restarts sitting time once the standing time is over', () => {
    const up = standUp(T0, S);
    expect(step(up, T0 + 3 * MIN - 1).event).toBeNull();
    expect(step(up, T0 + 3 * MIN)).toEqual({ posture: sitDown(T0 + 3 * MIN), event: 'satDown' });
  });
  it('treats 5 minutes without input as having stood up', () => {
    expect(step(alerted, T0 + 50 * MIN, 5 * MIN).posture.sittingSince).toBeNull();
    const away = step(alerted, T0 + 50 * MIN, 5 * MIN).posture;
    expect(step(away, T0 + 60 * MIN).posture).toEqual(sitDown(T0 + 60 * MIN));
  });
  it('joins an alert that falls inside a break to the start of that break', () => {
    const rest = { start: T0 + 42 * MIN, end: T0 + 47 * MIN };
    expect(step(sitDown(T0), rest.start, 0, rest).event).toBe('alert');
    expect(step(sitDown(T0), T0 + 30 * MIN, 0, { start: T0 + 30 * MIN, end: T0 + 35 * MIN }).event).toBeNull();
  });
  it('restarts after a long sleep and ignores a short one', () => {
    expect(wake(alerted, T0 + 200 * MIN, 5 * MIN)).toEqual(sitDown(T0 + 200 * MIN));
    expect(wake(sitDown(T0), T0 + 20 * MIN, 2 * MIN).sittingSince).toBe(T0 + 2 * MIN);
    expect(isAlerting(wake(alerted, T0 + 49 * MIN, 4 * MIN))).toBe(true);
  });
});

describe('goals', () => {
  const input = { name: ' English ', minutes: 30, focusMin: null, days: all };
  const goal = createGoal('g', input, '2026-12-01');
  const met = (...days: number[]): GoalProgress =>
    Object.fromEntries(days.map((d) => [`2026-12-${String(d).padStart(2, '0')}`, { ms: 30 * MIN, met: true }]));

  it('counts days in a row, and today only once it is met', () => {
    expect(streak(goal, met(24, 25, 26), '2026-12-27')).toBe(3);
    expect(streak(goal, met(24, 25, 26, 27), '2026-12-27')).toBe(4);
  });
  it('breaks when a planned day is missed', () => {
    expect(streak(goal, met(23, 24, 26), '2026-12-27')).toBe(1);
    expect(streak(goal, met(24, 25), '2026-12-27')).toBe(0);
  });
  it('is not broken by days off', () => {
    const weekdays = createGoal('g', { ...input, days: [true, true, true, true, true, false, false] }, '2026-12-01');
    expect(streak(weekdays, met(24, 25), '2026-12-28')).toBe(2);
  });
  it('keeps the streak when days or minutes are edited', () => {
    const p = met(24, 25, 26);
    const mwf = createGoal('g', { ...input, days: [true, false, true, false, true, false, false] }, '2026-12-01');
    const wide = editGoal(mwf, input, '2026-12-27');
    expect(streak(wide, met(21, 23, 25), '2026-12-27')).toBe(3);
    expect(streak(editGoal(goal, { ...input, minutes: 90 }, '2026-12-27'), p, '2026-12-27')).toBe(3);
  });
  it('marks a day as met when the minutes are reached, and keeps it', () => {
    const p = addProgress(goal, { ms: 29 * MIN, met: false }, MIN);
    expect(p).toEqual({ ms: 30 * MIN, met: true });
    expect(addProgress({ ...goal, minutes: 60 }, p, 1000).met).toBe(true);
  });
  it('gives the percentage of a day, and 100 only when it is met', () => {
    expect(dayPercent(goal, undefined)).toBe(0);
    expect(dayPercent(goal, { ms: 15 * MIN, met: false })).toBe(50);
    expect(dayPercent(goal, { ms: 30 * MIN - 1, met: false })).toBe(99);
    expect(dayPercent({ ...goal, minutes: 60 }, { ms: 30 * MIN, met: true })).toBe(100);
    expect(dayPercent({ ...goal, minutes: 10 }, { ms: 15 * MIN, met: false })).toBe(99);
  });
  it('validates name, minutes and days', () => {
    expect(validateGoal(input)).toEqual({});
    expect(validateGoal({ name: ' ', minutes: 2, focusMin: null, days: all.map(() => false) })).toEqual({ name: true, minutes: true, days: true });
  });
  it('gives accessories by streak and never takes them back', () => {
    expect(earned([], 21)).toEqual(['hat', 'scarf']);
    expect(earned(['hat', 'scarf'], 0)).toEqual(['hat', 'scarf']);
    expect(nextReward(['hat'])?.id).toBe('scarf');
    expect(nextReward(['hat', 'scarf', 'glasses'])).toBeNull();
  });
});

describe('tasks', () => {
  const t = (id: string, createdDay: string, doneDay: string | null) => ({ id, title: id, goalId: null, createdDay, doneDay, minutes: null, spentMs: 0, addedMs: 0 });
  const list = [t('old', '2026-12-26', null), t('doneBefore', '2026-12-26', '2026-12-26'), t('doneToday', '2026-12-26', '2026-12-27'), t('new', '2026-12-27', null)];
  it('carries unfinished tasks to the next day', () => {
    expect(tasksFor(list, '2026-12-27', true).map((x) => x.id)).toEqual(['old', 'doneToday', 'new']);
  });
  it('leaves them behind when carrying over is off', () => {
    expect(tasksFor(list, '2026-12-27', false).map((x) => x.id)).toEqual(['doneToday', 'new']);
  });
});

describe('settings', () => {
  it('ignores unknown, out of range and wrongly typed values', () => {
    const r = mergeSettings(S, { focusMin: 50, shortBreakMin: 0, sound: 'yes', companion: 'fox', evil: 1, __proto__: { a: 1 } });
    expect(r).toEqual({ ...S, focusMin: 50 });
  });
  it('drops the settings of earlier versions', () => {
    expect(mergeSettings(S, { alertGrowsMin: 5, alertCentersMin: 9, insistSec: 60 })).toEqual(S);
  });
});

describe('placement', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const pill = { width: 204, height: 64 };
  it('snaps near an edge and expands inwards', () => {
    expect(settle({ x: 1700, y: 20, ...pill }, area, true)).toEqual({ h: 'right', v: 'top', x: 1904, y: 16 });
  });
  it('stays where it was dropped away from the edges', () => {
    expect(settle({ x: 700, y: 700, ...pill }, area, true)).toEqual({ h: 'left', v: 'bottom', x: 700, y: 764 });
  });
  it('brings back a widget that is off screen', () => {
    const p = settle({ x: 5000, y: -300, ...pill }, area, false);
    expect(cardRect(p, pill)).toEqual({ x: 1716, y: 0, ...pill });
  });
  it('works on a monitor to the left of the main one', () => {
    const p = settle({ x: -1900, y: 500, ...pill }, { ...area, x: -1920 }, true);
    expect(p.x).toBe(-1904);
    expect(stageBounds(p).x).toBe(-1928);
  });
  it('centers the card itself, whatever corner it grows from', () => {
    const card = { width: 600, height: 400 };
    for (const h of ['left', 'right'] as const)
      for (const v of ['top', 'bottom'] as const)
        expect(cardRect(centered({ x: 1, y: 1, h, v }, card, area), card)).toEqual({ ...card, x: area.x + (area.width - 600) / 2, y: area.y + (area.height - 400) / 2 });
  });
});
