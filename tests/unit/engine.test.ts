import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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
  app.run({ type: 'addTask', title: 'Unit 4', goalId: goal().id, minutes: 25 });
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
    app.run({ type: 'addGoal', goal: { ...goalInput, minutes: 60, focusMin: 50 } });
    app.run({ type: 'startGoal', id: goal().id });
    expect(app.snapshot().timer.durationMs).toBe(50 * MIN);
  });
  it('shows the part of the goal reached on each day, without counting it for the streak', () => {
    startEnglish();
    pass(12 * MIN);
    expect(goal().week[0]).toEqual({ planned: true, met: false, percent: 40 });
    expect(goal().week[1]).toEqual({ planned: true, met: false, percent: 0 });
    app.run({ type: 'leave' });
    now += 24 * 60 * MIN;
    app.tick();
    expect(goal()).toMatchObject({ streak: 0, week: [{ percent: 40 }, { percent: 0 }, {}, {}, {}, {}, {}] });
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
    expect(app.snapshot().posture).toMatchObject({ alert: false, sittingMs: 0 });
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
  it('pauses focus while standing', () => {
    startEnglish();
    pass(5 * MIN);
    app.run({ type: 'standUp' });
    pass(2 * MIN);
    expect(app.snapshot().timer).toMatchObject({ elapsedMs: 5 * MIN, pauseReason: 'standing' });
  });
  it('counts the time for the goal when working while standing, straight from the alert', () => {
    app.run({ type: 'setSettings', patch: { standEveryMin: 10 } });
    startEnglish();
    pass(10 * MIN);
    expect(app.run({ type: 'workStanding' })).toEqual({ ok: true });
    expect(app.snapshot()).toMatchObject({ timer: { running: true }, posture: { alert: false, working: true, upMs: 3 * MIN }, centered: false });
    pass(2 * MIN);
    expect(goal().todayMs).toBe(12 * MIN);
    pass(2 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { running: true, elapsedMs: 14 * MIN }, posture: { working: false, upMs: null, sittingMs: MIN }, centered: false });
  });
  it('goes on with the focus that standing paused, without standing for longer', () => {
    startEnglish();
    pass(5 * MIN);
    app.run({ type: 'standUp' });
    pass(MIN);
    app.run({ type: 'workStanding' });
    pass(MIN);
    expect(app.snapshot()).toMatchObject({ timer: { running: true, elapsedMs: 6 * MIN }, posture: { working: true, upMs: MIN } });
  });
  it('does not take a pause while working standing as sitting down', () => {
    startEnglish();
    app.run({ type: 'workStanding' });
    app.run({ type: 'pause' });
    app.run({ type: 'resume' });
    expect(app.snapshot().posture).toMatchObject({ working: true, upMs: 3 * MIN });
    app.run({ type: 'sitDown' });
    expect(app.snapshot()).toMatchObject({ timer: { running: true }, posture: { working: false, upMs: null, sittingMs: 0 }, centered: false });
  });
  it('shows a break that starts while working standing', () => {
    startEnglish();
    pass(24 * MIN);
    app.run({ type: 'workStanding' });
    pass(MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'break' }, notice: true, centered: true });
  });
  it('keeps working while standing through a short sleep', () => {
    startEnglish();
    app.run({ type: 'workStanding' });
    app.suspend();
    now += 2 * MIN;
    app.wake();
    expect(app.snapshot()).toMatchObject({ timer: { running: false, pauseReason: 'sleep' }, posture: { working: true, upMs: 3 * MIN } });
  });
  it('has nothing to work on while standing without a focus', () => {
    expect(app.run({ type: 'workStanding' })).toEqual({ ok: false });
  });
  it('skips the break to work standing when the alert coincides with it', () => {
    app.run({ type: 'setSettings', patch: { standEveryMin: 27 } });
    app.run({ type: 'addGoal', goal: { ...goalInput, minutes: 60 } });
    app.run({ type: 'startGoal', id: goal().id });
    pass(25 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'break', held: 'English' }, posture: { alert: true } });
    expect(app.run({ type: 'workStanding' })).toEqual({ ok: true });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'focus', running: true }, posture: { alert: false, working: true, upMs: 3 * MIN }, centered: false });
    pass(2 * MIN);
    expect(goal().todayMs).toBe(27 * MIN);
  });
  it('asks what to work on while standing when the break had nothing to go back to', () => {
    app.run({ type: 'setSettings', patch: { standEveryMin: 27 } });
    startEnglish();
    pass(25 * MIN);
    app.run({ type: 'workStanding' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, posture: { working: true }, notice: true });
    app.run({ type: 'startGoal', id: goal().id });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'focus', running: true }, posture: { working: true }, centered: false });
  });
  it('offers the same choice when the break is waiting to start', () => {
    app.run({ type: 'setSettings', patch: { standEveryMin: 27, autoBreak: false } });
    app.run({ type: 'addGoal', goal: { ...goalInput, minutes: 90 } });
    app.run({ type: 'startGoal', id: goal().id });
    pass(27 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'breakReady' }, posture: { alert: true } });
    app.run({ type: 'workStanding' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'focus', running: true }, posture: { working: true } });
    pass(30 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'breakReady' }, posture: { alert: true } });
    app.run({ type: 'standUp' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'break', running: true }, posture: { alert: false, working: false, upMs: 3 * MIN }, centered: false });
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

describe('what comes next, in the center', () => {
  const centered = () => app.snapshot().centered;
  it('shows a break at once, and the next-task question when it ends', () => {
    startEnglish();
    pass(25 * MIN - 1000);
    expect(centered()).toBe(false);
    pass(1000);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'break' }, notice: true, centered: true });
    app.run({ type: 'seen' });
    expect(centered()).toBe(false);
    pass(5 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, notice: true, centered: true });
    app.run({ type: 'startTask', id: app.snapshot().tasks[0]!.id });
    expect(centered()).toBe(false);
  });
  it('asks what is next after finishing a task or skipping a break', () => {
    startEnglish();
    app.run({ type: 'finishTask' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, centered: true });
    app.run({ type: 'addTask', title: 'Unit 5', goalId: null, minutes: 25 });
    expect(centered()).toBe(true);
    app.run({ type: 'startTask', id: app.snapshot().tasks[1]!.id });
    pass(25 * MIN);
    app.run({ type: 'skipBreak' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, centered: true });
  });
  it('leaves a task without finishing it, keeps its time and asks what is next', () => {
    startEnglish();
    pass(5 * MIN);
    app.run({ type: 'cancel' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, tasks: [{ done: false }], goals: [{ todayMs: 5 * MIN }], centered: true });
    expect(app.run({ type: 'cancel' })).toEqual({ ok: false });
  });
  it('centers the stand-up alert until one of its buttons is used', () => {
    pass(45 * MIN);
    app.run({ type: 'seen' });
    expect(app.snapshot()).toMatchObject({ posture: { alert: true }, centered: true });
    app.run({ type: 'snooze' });
    expect(centered()).toBe(false);
  });
  it('asks whether to go on when standing time ends, without starting by itself', () => {
    startEnglish();
    pass(5 * MIN);
    app.run({ type: 'standUp' });
    expect(centered()).toBe(false);
    pass(4 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'focus', running: false, elapsedMs: 5 * MIN, pauseReason: 'user' }, centered: true });
    app.run({ type: 'resume' });
    expect(app.snapshot()).toMatchObject({ timer: { running: true }, centered: false });
  });
  it('announces a break and a stand-up alert only once', () => {
    app.run({ type: 'setSettings', patch: { standEveryMin: 27 } });
    startEnglish();
    pass(25 * MIN);
    expect(app.snapshot()).toMatchObject({ posture: { alert: true }, notice: false, centered: true });
    app.run({ type: 'snooze' });
    expect(centered()).toBe(false);
  });
  it('asks for the next task only when the person is back', () => {
    app.run({ type: 'setSettings', patch: { stayUpMin: 10 } });
    startEnglish();
    pass(25 * MIN);
    app.run({ type: 'standUp' });
    pass(9 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, centered: false });
    pass(MIN);
    expect(centered()).toBe(true);
  });
});

describe('goals and the length of their tasks', () => {
  const projects = { ...goalInput, name: 'Projects', minutes: 240, focusMin: 50 };
  const meeting = (minutes: number | null = 60) => {
    app.run({ type: 'addGoal', goal: projects });
    app.run({ type: 'addTask', title: 'Meeting', goalId: goal().id, minutes });
  };
  const task = () => app.snapshot().tasks[0]!;
  const startGoal = () => app.run({ type: 'startGoal', id: goal().id });

  it('starts a goal without a task and credits its time', () => {
    app.run({ type: 'addGoal', goal: projects });
    expect(startGoal()).toEqual({ ok: true });
    expect(app.snapshot().timer).toMatchObject({ phase: 'focus', title: 'Projects', taskId: null, durationMs: 50 * MIN });
    pass(50 * MIN);
    expect(goal()).toMatchObject({ todayMs: 50 * MIN, leftMs: 190 * MIN });
  });
  it('leaves 3 of 4 hours when a task of the goal takes one', () => {
    meeting();
    expect(goal()).toMatchObject({ leftMs: 180 * MIN, inTasksMs: 60 * MIN });
  });
  it('still leaves 3 hours once the task is ticked, because its time counts', () => {
    meeting();
    app.run({ type: 'toggleTask', id: task().id });
    expect(goal()).toMatchObject({ todayMs: 60 * MIN, leftMs: 180 * MIN, inTasksMs: 0 });
    crash();
    expect(goal().todayMs).toBe(60 * MIN);
    app.run({ type: 'toggleTask', id: task().id });
    expect(goal()).toMatchObject({ todayMs: 0, leftMs: 180 * MIN, inTasksMs: 60 * MIN });
  });
  it('takes back a met day when the tick that met it is undone', () => {
    app.run({ type: 'addGoal', goal: { ...projects, minutes: 60 } });
    app.run({ type: 'addTask', title: 'Meeting', goalId: goal().id, minutes: 60 });
    app.run({ type: 'toggleTask', id: task().id });
    expect(goal().streak).toBe(1);
    app.run({ type: 'toggleTask', id: task().id });
    expect(goal().streak).toBe(0);
  });
  it('runs a task for its own length, and counts the real time if it was timed', () => {
    meeting();
    app.run({ type: 'startTask', id: task().id });
    expect(app.snapshot().timer.durationMs).toBe(60 * MIN);
    pass(20 * MIN);
    expect(goal()).toMatchObject({ todayMs: 20 * MIN, leftMs: 180 * MIN, inTasksMs: 40 * MIN });
    crash();
    app.run({ type: 'startTask', id: task().id });
    expect(app.snapshot().timer.durationMs).toBe(40 * MIN);
    app.run({ type: 'finishTask' });
    expect(goal()).toMatchObject({ todayMs: 20 * MIN, leftMs: 220 * MIN });
  });
  it('makes the last session only as long as what is left', () => {
    app.run({ type: 'addGoal', goal: { ...projects, minutes: 60 } });
    startGoal();
    pass(50 * MIN);
    startGoal();
    expect(app.snapshot().timer.durationMs).toBe(10 * MIN);
  });
  it('leaves a goal without finishing anything', () => {
    app.run({ type: 'addGoal', goal: projects });
    startGoal();
    pass(MIN);
    app.run({ type: 'cancel' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, goals: [{ todayMs: MIN }] });
  });
  it('stops when the goal in focus is deleted', () => {
    app.run({ type: 'addGoal', goal: projects });
    startGoal();
    app.run({ type: 'deleteGoal', id: goal().id });
    expect(app.snapshot().timer.phase).toBe('choosing');
  });
  it('checks the length of a task', () => {
    const add = { type: 'addTask', title: 'x', goalId: null };
    expect(parseCommand(add)).toEqual({ ...add, minutes: null });
    expect(parseCommand({ ...add, minutes: 60 })).toEqual({ ...add, minutes: 60 });
    for (const minutes of [0, 1.5, 721, '60']) expect(parseCommand({ ...add, minutes })).toBeNull();
  });
  it('opens the data of version 0.1 without losing anything', () => {
    const path = join(dir, 'old.db');
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE goals (id TEXT PRIMARY KEY, name TEXT NOT NULL, minutes INTEGER NOT NULL, focus_min INTEGER, schedule TEXT NOT NULL) STRICT;
      CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL, created_day TEXT NOT NULL, done_day TEXT) STRICT;
      CREATE TABLE progress (goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE, day TEXT NOT NULL, ms INTEGER NOT NULL, met INTEGER NOT NULL, PRIMARY KEY (goal_id, day)) STRICT;
      CREATE TABLE docs (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      INSERT INTO goals VALUES ('g', 'English', 30, NULL, '[]');
      INSERT INTO tasks VALUES ('t', 'Unit 4', 'g', '2026-12-27', NULL);
      INSERT INTO progress VALUES ('g', '2026-12-27', 5, 0);
      PRAGMA user_version = 1;`);
    old.close();
    const read = () => {
      const s = new SqliteStore(path);
      const all = [s.goals().length, s.tasks(), s.progress()];
      s.close();
      return all;
    };
    const expected = [1, [{ id: 't', title: 'Unit 4', goalId: 'g', createdDay: '2026-12-27', doneDay: null, minutes: null, spentMs: 0, addedMs: 0 }], { g: { '2026-12-27': { ms: 5, met: false } } }];
    expect(read()).toEqual(expected);
    expect(read()).toEqual(expected);
  });
});

describe('saying when the person sat down', () => {
  const dueIn = () => app.snapshot().posture.dueInMs;
  const sit = () => app.run({ type: 'sitDown' });
  it('counts from that instant, without touching the focus', () => {
    startEnglish();
    pass(20 * MIN);
    expect(dueIn()).toBe(25 * MIN);
    sit();
    expect(dueIn()).toBe(45 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { running: true, elapsedMs: 20 * MIN }, posture: { sittingMs: 0 }, centered: false });
  });
  it('answers an alert that came too early', () => {
    pass(45 * MIN);
    sit();
    expect(app.snapshot()).toMatchObject({ posture: { alert: false }, centered: false });
    pass(45 * MIN - 1000);
    expect(app.snapshot().posture.alert).toBe(false);
    pass(1000);
    expect(app.snapshot().posture.alert).toBe(true);
  });
  it('ends standing time early and goes on with the focus', () => {
    startEnglish();
    app.run({ type: 'standUp' });
    pass(MIN);
    sit();
    expect(app.snapshot()).toMatchObject({ timer: { running: true }, posture: { upMs: null, sittingMs: 0 }, centered: false });
  });
  it('ends standing time early and asks what is next when nothing was running', () => {
    app.run({ type: 'standUp' });
    sit();
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, centered: true });
  });
  it('is also what answering after standing time means', () => {
    startEnglish();
    app.run({ type: 'standUp' });
    pass(8 * MIN);
    app.run({ type: 'resume' });
    expect(dueIn()).toBe(45 * MIN);
    pass(MIN);
    app.run({ type: 'pause' });
    app.run({ type: 'resume' });
    expect(dueIn()).toBe(44 * MIN);
  });
});

describe('tasks without a length', () => {
  const task = () => app.snapshot().tasks[0]!;
  const start = () => app.run({ type: 'startTask', id: task().id });
  beforeEach(() => {
    app.run({ type: 'addGoal', goal: { ...goalInput, minutes: 240 } });
    app.run({ type: 'addTask', title: 'Emails', goalId: goal().id });
    start();
  });
  it('count the time without an end, and credit it to the goal', () => {
    pass(24 * MIN);
    expect(app.snapshot().timer).toMatchObject({ phase: 'focus', running: true, durationMs: 0, elapsedMs: 24 * MIN, breakInMs: MIN });
    expect(task().spentMs).toBe(24 * MIN);
    expect(goal()).toMatchObject({ todayMs: 24 * MIN, leftMs: 216 * MIN });
  });
  it('go on from the time they already had, also after a restart', () => {
    pass(10 * MIN);
    app.run({ type: 'cancel' });
    pass(3 * MIN);
    start();
    pass(5 * MIN);
    expect(app.snapshot().timer.elapsedMs).toBe(15 * MIN);
    crash();
    expect(app.snapshot().timer).toMatchObject({ durationMs: 0, elapsedMs: 15 * MIN, pauseReason: 'restored' });
    app.run({ type: 'finishTask' });
    expect(task()).toMatchObject({ done: true, spentMs: 15 * MIN });
    expect(goal().todayMs).toBe(15 * MIN);
  });
  it('stop counting while paused or asleep', () => {
    pass(5 * MIN);
    app.run({ type: 'pause' });
    pass(5 * MIN);
    app.run({ type: 'resume' });
    app.suspend();
    now += 60 * MIN;
    app.wake();
    expect(task().spentMs).toBe(5 * MIN);
  });
  it('is also how a task goes on once its length is used up', () => {
    app.run({ type: 'addTask', title: 'Meeting', goalId: null, minutes: 10 });
    const id = app.snapshot().tasks[1]!.id;
    app.run({ type: 'startTask', id });
    pass(10 * MIN);
    expect(app.snapshot().timer.phase).toBe('break');
    app.run({ type: 'startTask', id });
    pass(MIN);
    expect(app.snapshot().timer).toMatchObject({ durationMs: 0, elapsedMs: 11 * MIN });
  });
});

describe('breaks pause what was in focus', () => {
  const first = () => app.snapshot().tasks[0]!;
  const timer = () => app.snapshot().timer;
  const addGoal = (minutes = 240) => app.run({ type: 'addGoal', goal: { ...goalInput, minutes } });
  const startTask = (minutes: number | null) => {
    app.run({ type: 'addTask', title: 'Emails', goalId: goal()?.id ?? null, minutes });
    app.run({ type: 'startTask', id: first().id });
  };

  it('pauses a tracked task and offers to go on with it', () => {
    addGoal();
    startTask(null);
    pass(25 * MIN);
    expect(timer()).toMatchObject({ phase: 'break', held: 'Emails' });
    pass(5 * MIN);
    expect(first().spentMs).toBe(25 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'focus', running: false, title: 'Emails', elapsedMs: 25 * MIN }, centered: true });
    pass(10 * MIN);
    expect(first().spentMs).toBe(25 * MIN);
    app.run({ type: 'resume' });
    pass(25 * MIN);
    expect(timer().phase).toBe('break');
    expect(goal().todayMs).toBe(50 * MIN);
  });
  it('does the same with a goal, until its day is complete', () => {
    addGoal(30);
    app.run({ type: 'startGoal', id: goal().id });
    pass(30 * MIN);
    expect(timer()).toMatchObject({ phase: 'focus', running: false, title: 'English', durationMs: 5 * MIN });
    app.run({ type: 'resume' });
    pass(5 * MIN);
    expect(timer()).toMatchObject({ phase: 'break', held: null });
    pass(5 * MIN);
    expect(timer().phase).toBe('choosing');
  });
  it('can be taken at any time', () => {
    addGoal();
    startTask(60);
    pass(40 * MIN);
    expect(timer()).toMatchObject({ phase: 'focus', breakInMs: null });
    expect(app.run({ type: 'takeBreak' })).toEqual({ ok: true });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'break', held: 'Emails' }, centered: false });
    expect(app.run({ type: 'takeBreak' })).toEqual({ ok: false });
    pass(5 * MIN);
    expect(timer()).toMatchObject({ phase: 'focus', running: false, durationMs: 20 * MIN });
    expect(goal().todayMs).toBe(40 * MIN);
  });
  it('goes on with a task that is past its length', () => {
    startTask(10);
    pass(15 * MIN);
    expect(timer().phase).toBe('choosing');
    app.run({ type: 'startTask', id: first().id });
    pass(30 * MIN);
    expect(timer()).toMatchObject({ phase: 'focus', running: false, title: 'Emails', elapsedMs: 35 * MIN });
  });
  it('goes straight back when the break is skipped', () => {
    addGoal();
    startTask(null);
    pass(26 * MIN);
    app.run({ type: 'skipBreak' });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'focus', running: true, elapsedMs: 25 * MIN }, centered: false });
  });
  it('asks what is next if the paused task is finished or deleted meanwhile', () => {
    addGoal();
    for (const type of ['toggleTask', 'deleteTask'] as const) {
      startTask(null);
      app.run({ type: 'takeBreak' });
      app.run({ type, id: first().id });
      expect(timer().held).toBeNull();
      pass(5 * MIN);
      expect(timer().phase).toBe('choosing');
      if (type === 'toggleTask') app.run({ type: 'deleteTask', id: first().id });
    }
    app.run({ type: 'startGoal', id: goal().id });
    app.run({ type: 'takeBreak' });
    app.run({ type: 'deleteGoal', id: goal().id });
    pass(5 * MIN);
    expect(timer().phase).toBe('choosing');
  });
  it('remembers what was paused after a restart, and opens older data', () => {
    addGoal();
    startTask(null);
    app.run({ type: 'takeBreak' });
    crash();
    pass(5 * MIN);
    expect(timer()).toMatchObject({ phase: 'focus', running: false, title: 'Emails' });
    store.saveDoc('timer', JSON.parse('{"phase":"break","taskId":null,"goalId":null,"durationMs":300000,"elapsedMs":0,"countedTo":' + now + ',"pauseReason":null,"longBreak":false,"rounds":1}'));
    crash();
    pass(5 * MIN);
    expect(timer().phase).toBe('choosing');
  });
});

describe('leaving the computer', () => {
  const timer = () => app.snapshot().timer;
  const startGoal = () => {
    app.run({ type: 'addGoal', goal: { ...goalInput, minutes: 240 } });
    app.run({ type: 'startGoal', id: goal().id });
  };
  const leave = () => app.run({ type: 'leave' });
  const back = () => app.run({ type: 'back' });

  it('stops everything, even if somebody uses the computer', () => {
    startGoal();
    pass(20 * MIN);
    leave();
    events = [];
    pass(120 * MIN);
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'away', held: 'English', elapsedMs: 120 * MIN }, posture: { alert: false, dueInMs: null }, centered: true });
    expect(goal().todayMs).toBe(20 * MIN);
    expect(events).toEqual([]);
  });
  it('goes on with the goal on return, with the break and the stand-up alert starting over', () => {
    startGoal();
    pass(20 * MIN);
    leave();
    pass(60 * MIN);
    expect(back()).toEqual({ ok: true });
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'focus', running: true, title: 'English', breakInMs: 25 * MIN }, posture: { dueInMs: 45 * MIN }, centered: false });
    pass(5 * MIN);
    expect(goal().todayMs).toBe(25 * MIN);
    expect(back()).toEqual({ ok: false });
  });
  it('keeps the time of a task', () => {
    app.run({ type: 'addTask', title: 'Emails', goalId: null });
    app.run({ type: 'startTask', id: app.snapshot().tasks[0]!.id });
    pass(20 * MIN);
    leave();
    pass(30 * MIN);
    back();
    expect(timer()).toMatchObject({ running: true, title: 'Emails', elapsedMs: 20 * MIN, breakInMs: 25 * MIN });
  });
  it('replaces a break or standing time, and goes back to what they paused', () => {
    startGoal();
    for (const type of ['takeBreak', 'standUp'] as const) {
      app.run({ type });
      leave();
      pass(30 * MIN);
      expect(timer()).toMatchObject({ phase: 'away', held: 'English' });
      back();
      expect(app.snapshot()).toMatchObject({ timer: { running: true, title: 'English' }, posture: { upMs: null } });
    }
  });
  it('asks what is next on return when nothing was in focus', () => {
    leave();
    pass(10 * MIN);
    back();
    expect(app.snapshot()).toMatchObject({ timer: { phase: 'choosing' }, centered: true });
  });
  it('asks what is next if the goal was deleted meanwhile', () => {
    startGoal();
    leave();
    app.run({ type: 'deleteGoal', id: goal().id });
    back();
    expect(timer().phase).toBe('choosing');
  });
  it('is remembered through sleep and a restart, into the next day', () => {
    startGoal();
    pass(20 * MIN);
    leave();
    app.suspend();
    now += 60 * MIN;
    app.wake();
    crash();
    expect(timer()).toMatchObject({ phase: 'away', held: 'English' });
    now = new Date('2026-12-29T09:00:00').getTime();
    app.tick();
    back();
    expect(app.snapshot()).toMatchObject({ today: '2026-12-29', timer: { running: true, title: 'English' }, goals: [{ todayMs: 0 }] });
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
