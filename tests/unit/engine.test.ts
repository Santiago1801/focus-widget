import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCommand } from '../../src/application/commands';
import { Engine, type AppEvent } from '../../src/application/engine';
import { SqliteStore } from '../../src/infrastructure/sqlite-store';

const MIN = 60_000;
const every = [true, true, true, true, true, true, true];
const goalInput = { name: 'English', minutes: 30, focusMin: null, days: every };

let dir: string, now: number, idle: number, ids: number, events: AppEvent[], store: SqliteStore, app: Engine;

function open() {
  store = new SqliteStore(join(dir, 'data.db'));
  app = new Engine({ store, now: () => now, idleMs: () => idle, newId: () => `id${++ids}` }, (e) => events.push(e));
}
/** Closes without saving, as in a crash. */
function crash() {
  store.close();
  open();
}
function pass(ms: number) {
  const end = now + ms;
  while (now < end) {
    now = Math.min(end, now + 1000);
    app.tick();
  }
}
const goal = () => app.snapshot().goals[0]!;
function startEnglish() {
  app.run({ type: 'addGoal', goal: goalInput });
  app.run({ type: 'addTask', title: 'Unit 4', goalId: goal().id });
  app.run({ type: 'startTask', id: app.snapshot().tasks[0]!.id });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'focus-'));
  now = new Date('2026-12-28T10:00:00').getTime();
  idle = ids = 0;
  events = [];
  open();
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('focus and goals', () => {
  it('credits focused time to the goal of the task and builds the streak', () => {
    startEnglish();
    pass(31 * MIN);
    expect(goal()).toMatchObject({ todayMs: 25 * MIN, streak: 0 });
    expect(events).toEqual(['focusEnded', 'breakEnded']);
    app.run({ type: 'startTask', id: app.snapshot().tasks[0]!.id });
    pass(5 * MIN);
    expect(goal()).toMatchObject({ todayMs: 30 * MIN, streak: 1 });
  });
  it('adds no minutes when a task is ticked, and asks for the next one', () => {
    startEnglish();
    app.run({ type: 'finishTask' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, tasks: [{ done: true }] });
    expect(goal().todayMs).toBe(0);
  });
  it('splits focus across midnight between both days', () => {
    now = new Date('2026-12-28T23:50:00').getTime();
    startEnglish();
    pass(25 * MIN);
    expect(goal().todayMs).toBe(15 * MIN);
    expect(store.progress()[goal().id]!['2026-12-28']!.ms).toBe(10 * MIN);
  });
  it('uses the focus length of the goal when it has one', () => {
    app.run({ type: 'addGoal', goal: { ...goalInput, focusMin: 50 } });
    app.run({ type: 'addTask', title: 'x', goalId: goal().id });
    app.run({ type: 'startTask', id: app.snapshot().tasks[0]!.id });
    expect(app.snapshot().timer.durationMs).toBe(50 * MIN);
  });
  it('counts today as met when an edit lowers the minutes below what is done', () => {
    startEnglish();
    pass(10 * MIN);
    app.run({ type: 'editGoal', id: goal().id, goal: { ...goalInput, minutes: 10 } });
    expect(goal().streak).toBe(1);
  });
  it('keeps the tasks and the running focus when their goal is deleted', () => {
    startEnglish();
    app.run({ type: 'deleteGoal', id: goal().id });
    pass(MIN);
    expect(app.snapshot()).toMatchObject({ goals: [], tasks: [{ goalId: null }], timer: { phase: 'focus', elapsedMs: MIN } });
    crash();
    expect(app.snapshot()).toMatchObject({ goals: [], tasks: [{ goalId: null }] });
  });
  it('rejects an invalid goal and says why', () => {
    expect(app.run({ type: 'addGoal', goal: { ...goalInput, name: '' } })).toEqual({ ok: false, errors: { name: true } });
    expect(app.snapshot().goals).toEqual([]);
  });
});

describe('sleep', () => {
  it('pauses at the instant of suspension and never credits time asleep', () => {
    startEnglish();
    pass(10 * MIN);
    app.suspend();
    now += 1000;
    app.tick();
    now += 120 * MIN;
    app.wake();
    expect(app.snapshot().timer).toMatchObject({ elapsedMs: 10 * MIN, running: false, pauseReason: 'sleep' });
    expect(goal().todayMs).toBe(10 * MIN);
    app.run({ type: 'resume' });
    pass(MIN);
    expect(goal().todayMs).toBe(11 * MIN);
  });
  it('behaves the same when the system never reports the suspension', () => {
    startEnglish();
    pass(10 * MIN);
    now += 120 * MIN;
    app.tick();
    expect(app.snapshot().timer).toMatchObject({ elapsedMs: 10 * MIN, pauseReason: 'sleep' });
    expect(app.snapshot().posture).toMatchObject({ level: 0, sittingMs: 0 });
  });
  it('recovers by itself when the wake-up is never reported', () => {
    startEnglish();
    app.suspend();
    now += 10 * MIN;
    app.tick();
    app.run({ type: 'resume' });
    pass(MIN);
    expect(app.snapshot().timer.elapsedMs).toBe(MIN);
  });
  it('asks for the next task if the break ran out, with a single event', () => {
    startEnglish();
    pass(26 * MIN);
    app.suspend();
    now += 60 * MIN;
    app.wake();
    expect(app.snapshot().timer.phase).toBe('choosing');
    expect(events).toEqual(['focusEnded', 'breakEnded']);
  });
  it('does not pile up alerts and restarts sitting time', () => {
    pass(44 * MIN);
    app.suspend();
    now += 60 * MIN;
    app.wake();
    pass(44 * MIN);
    expect(events).toEqual([]);
    pass(MIN);
    expect(events).toEqual(['alert']);
  });
  it('carries tasks over when the computer wakes up on another day', () => {
    startEnglish();
    app.suspend();
    now = new Date('2026-12-29T09:00:00').getTime();
    app.wake();
    expect(app.snapshot()).toMatchObject({ today: '2026-12-29', tasks: [{ carried: true, done: false }] });
    expect(goal().todayMs).toBe(0);
  });
  it('has everything on disk before sleeping, in case the battery dies', () => {
    startEnglish();
    pass(7 * MIN + 3000);
    app.suspend();
    crash();
    expect(goal().todayMs).toBe(7 * MIN + 3000);
    expect(app.snapshot().timer).toMatchObject({ elapsedMs: 7 * MIN + 3000, running: false });
  });
});

describe('back care', () => {
  it('pauses focus while standing and continues on return', () => {
    startEnglish();
    pass(5 * MIN);
    app.run({ type: 'standUp' });
    pass(2 * MIN);
    expect(app.snapshot().timer).toMatchObject({ elapsedMs: 5 * MIN, pauseReason: 'standing' });
    pass(2 * MIN);
    expect(app.snapshot().timer).toMatchObject({ elapsedMs: 6 * MIN, running: true });
  });
  it('says that it slept, not that the person is standing, after a long sleep', () => {
    startEnglish();
    pass(5 * MIN);
    app.run({ type: 'standUp' });
    app.suspend();
    now += 30 * MIN;
    app.wake();
    expect(app.snapshot()).toMatchObject({ timer: { running: false, pauseReason: 'sleep' }, posture: { upMs: null } });
  });
  it('does the same when only the clock reveals the sleep', () => {
    startEnglish();
    app.run({ type: 'standUp' });
    now += 30 * MIN;
    app.tick();
    expect(app.snapshot().timer).toMatchObject({ running: false, pauseReason: 'sleep' });
  });
  it('does not say that the person is standing after a restart', () => {
    startEnglish();
    app.run({ type: 'standUp' });
    crash();
    expect(app.snapshot().timer).toMatchObject({ running: false, pauseReason: 'restored' });
  });
  it('shows one alert when it coincides with a break', () => {
    app.run({ type: 'setSettings', patch: { standEveryMin: 27 } });
    startEnglish();
    pass(25 * MIN);
    expect(events).toEqual(['focusEnded', 'alert']);
    app.run({ type: 'standUp' });
    pass(5 * MIN);
    expect(events.filter((e) => e === 'alert')).toHaveLength(1);
  });
});

describe('notices nobody responds to', () => {
  const SEC = 1000;
  const shown = () => [app.snapshot().notice, app.snapshot().centered];
  it('takes an unseen break to the center, then the next-task question', () => {
    startEnglish();
    pass(25 * MIN);
    expect(shown()).toEqual([1, false]);
    pass(20 * SEC);
    expect(shown()).toEqual([2, true]);
    pass(5 * MIN - 20 * SEC);
    expect(app.snapshot().timer.phase).toBe('choosing');
    expect(shown()).toEqual([1, false]);
    pass(20 * SEC);
    expect(shown()).toEqual([2, true]);
    app.run({ type: 'startTask', id: app.snapshot().tasks[0]!.id });
    expect(shown()).toEqual([0, false]);
  });
  it('stays in its corner once it has been seen', () => {
    startEnglish();
    pass(25 * MIN);
    app.run({ type: 'seen' });
    pass(MIN);
    expect(shown()).toEqual([0, false]);
    pass(4 * MIN);
    expect(shown()).toEqual([1, false]);
  });
  it('goes back to its corner when the break is skipped', () => {
    startEnglish();
    pass(26 * MIN);
    app.run({ type: 'skipBreak' });
    expect(shown()).toEqual([0, false]);
  });
  it('stays in the center while a task is being written there', () => {
    startEnglish();
    pass(31 * MIN);
    app.run({ type: 'addTask', title: 'Unit 5', goalId: null });
    expect(shown()).toEqual([2, true]);
  });
  it('waits for the time in the settings', () => {
    app.run({ type: 'setSettings', patch: { insistSec: 60 } });
    startEnglish();
    pass(25 * MIN + 59 * SEC);
    expect(shown()).toEqual([1, false]);
    pass(SEC);
    expect(shown()).toEqual([2, true]);
  });
  it('centers the stand-up alert, and seeing it is not enough', () => {
    pass(45 * MIN);
    app.run({ type: 'seen' });
    pass(20 * SEC);
    expect(app.snapshot()).toMatchObject({ posture: { level: 2 }, centered: true });
    app.run({ type: 'snooze' });
    expect(app.snapshot().centered).toBe(false);
  });
  it('announces a break and a stand-up alert only once', () => {
    app.run({ type: 'setSettings', patch: { standEveryMin: 27 } });
    startEnglish();
    pass(26 * MIN);
    app.run({ type: 'snooze' });
    pass(MIN);
    expect(shown()).toEqual([0, false]);
  });
  it('asks for the next task only when the person is back', () => {
    app.run({ type: 'setSettings', patch: { stayUpMin: 10 } });
    startEnglish();
    pass(25 * MIN);
    app.run({ type: 'standUp' });
    pass(9 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, notice: 0, centered: false });
    pass(MIN);
    expect(shown()).toEqual([1, false]);
    pass(20 * SEC);
    expect(shown()).toEqual([2, true]);
  });
  it('gives time to respond after waking up', () => {
    startEnglish();
    pass(25 * MIN + 5 * SEC);
    app.suspend();
    now += 2 * MIN;
    app.wake();
    expect(shown()).toEqual([1, false]);
  });
});

describe('storage', () => {
  const failOnce = (method: 'saveGoal' | 'saveTask' | 'saveDoc') =>
    vi.spyOn(store, method).mockImplementationOnce(() => {
      throw new Error('disk full');
    });
  it('leaves nothing behind when a goal cannot be saved, and keeps saving afterwards', () => {
    failOnce('saveGoal');
    expect(() => app.run({ type: 'addGoal', goal: goalInput })).toThrow('disk full');
    expect(app.snapshot().goals).toEqual([]);
    startEnglish();
    pass(5 * MIN);
    crash();
    expect(app.snapshot().goals).toHaveLength(1);
    expect(goal().todayMs).toBe(5 * MIN);
  });
  it('does not duplicate a task that is added again after a failure', () => {
    failOnce('saveTask');
    expect(() => app.run({ type: 'addTask', title: 'Unit 4', goalId: null })).toThrow('disk full');
    app.run({ type: 'addTask', title: 'Unit 4', goalId: null });
    expect(app.snapshot().tasks).toHaveLength(1);
  });
  it('undoes the whole change when only its last write fails', () => {
    startEnglish();
    pass(MIN);
    failOnce('saveDoc');
    expect(() => app.run({ type: 'finishTask' })).toThrow('disk full');
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'focus', running: true }, tasks: [{ done: false }] });
    crash();
    expect(app.snapshot().tasks).toMatchObject([{ done: false }]);
  });
  it('loses at most ten seconds in a crash', () => {
    startEnglish();
    pass(5 * MIN + 9000);
    crash();
    expect(goal().todayMs).toBeGreaterThanOrEqual(5 * MIN);
  });
  it('keeps settings, goals, tasks and earned accessories', () => {
    app.run({ type: 'addGoal', goal: { ...goalInput, minutes: 5 } });
    app.run({ type: 'addTask', title: 'Practice', goalId: goal().id });
    app.run({ type: 'setSettings', patch: { companion: 'wolf' } });
    for (let d = 0; d < 7; d++) {
      app.run({ type: 'startTask', id: app.snapshot().tasks[0]!.id });
      pass(5 * MIN);
      app.suspend();
      now += 24 * 60 * MIN - 5 * MIN;
      app.wake();
    }
    crash();
    expect(app.snapshot()).toMatchObject({ settings: { companion: 'wolf' }, accessories: ['hat'], goals: [{ streak: 7 }], reward: { id: 'scarf' } });
  });
});

describe('messages from the windows', () => {
  it('accepts only well-formed commands', () => {
    expect(parseCommand({ type: 'pause', extra: 1 })).toEqual({ type: 'pause' });
    for (const bad of [null, 'pause', {}, { type: 'nope' }, { type: 'startTask' }, { type: 'addTask', title: 3, goalId: null }, { type: 'addGoal', goal: { name: 'x' } }]) {
      expect(parseCommand(bad)).toBeNull();
    }
  });
});
