import { attentionLevel, type AttentionLevel } from '../domain/attention';
import { addDays, dayOf, splitByDay, weekday } from '../domain/day';
import * as G from '../domain/goals';
import * as P from '../domain/posture';
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from '../domain/settings';
import { isTitleValid, tasksFor, type Task } from '../domain/tasks';
import * as T from '../domain/timer';
import type { Command, CommandResult } from './commands';
import type { Ports } from './ports';
import type { Snapshot } from './snapshot';

export type AppEvent = 'focusEnded' | 'breakEnded' | 'alert' | 'satDown';

/** How often running time is written to disk. A crash loses at most this much. */
const SAVE_EVERY_MS = 10_000;

export class Engine {
  private settings: Settings;
  private timer: T.Timer;
  private posture: P.Posture;
  private accessories: G.Accessory[];
  private goals: G.Goal[];
  private tasks: Task[];
  private progress: Record<string, G.GoalProgress>;
  private unsaved = new Map<string, { goalId: string; day: string }>();
  private lastTick: number;
  private lastSave: number;
  private asleepSince: number | null = null;
  /** Since when a break or a next-task question waits to be seen. */
  private noticeSince: number | null = null;

  constructor(
    private readonly ports: Ports,
    private readonly onEvent: (event: AppEvent) => void = () => {},
  ) {
    const { store } = ports;
    this.lastTick = this.lastSave = ports.now();
    this.settings = mergeSettings(DEFAULT_SETTINGS, store.doc('settings'));
    this.timer = T.restore(store.doc('timer') ?? T.IDLE_TIMER);
    // Nobody knows what happened while the app was closed, so sitting time starts now.
    this.posture = P.sitDown(this.lastTick);
    this.accessories = store.doc('accessories') ?? [];
    this.goals = store.goals();
    this.tasks = store.tasks();
    this.progress = store.progress();
  }

  tick(): void {
    const now = this.ports.now();
    if (this.asleepSince !== null) {
      // Ticks can still arrive while the computer is falling asleep.
      if (now - this.asleepSince <= T.GAP_MS) return;
      this.wake();
      return;
    }
    const gap = now - this.lastTick;
    if (gap > T.GAP_MS) this.slept(now, gap);
    this.advance(now);
  }

  /** The computer is about to sleep: stop at this instant and save. */
  suspend(): void {
    if (this.asleepSince !== null) return;
    this.tick();
    this.asleepSince = this.ports.now();
    this.timer = T.pause(this.timer, 'sleep');
    this.save();
  }

  wake(): void {
    if (this.asleepSince === null) return this.tick();
    const now = this.ports.now();
    this.slept(now, Math.max(0, now - this.asleepSince));
    this.asleepSince = null;
    this.advance(now);
    this.save();
  }

  private slept(now: number, ms: number): void {
    this.posture = P.wake(this.posture, now, ms);
    if (this.posture.upUntil === null) this.timer = T.noLongerStanding(this.timer, 'sleep');
    this.restartNotice(now);
  }

  /** Gives the person time to respond again, if something is still waiting. */
  private restartNotice(now: number): void {
    if (this.noticeSince !== null) this.noticeSince = now;
  }

  /** The stand-up alert goes first, and nobody is asked anything while standing. */
  private noticeLevel(now: number): AttentionLevel {
    if (this.posture.upUntil !== null || P.alertLevel(this.posture, now, this.settings) > 0) return 0;
    return attentionLevel(this.noticeSince, now, this.settings);
  }

  private advance(now: number): void {
    this.lastTick = now;
    const r = T.tick(this.timer, now, this.settings);
    this.timer = r.timer;
    if (r.focused) this.credit(r.timer.goalId, r.focused.from, r.focused.to);
    if (r.event) {
      this.noticeSince = now;
      this.onEvent(r.event);
    }

    const p = P.advance(this.posture, now, this.ports.idleMs(), this.settings, this.breakSpan());
    this.posture = p.posture;
    if (p.event === 'satDown' && this.timer.pauseReason === 'standing') this.timer = T.resume(this.timer, now);
    if (p.event === 'satDown') this.restartNotice(now);
    if (p.event) this.onEvent(p.event);

    if (r.event || p.event || now - this.lastSave >= SAVE_EVERY_MS || now < this.lastSave) this.save();
  }

  private breakSpan(): P.BreakSpan | null {
    const { phase, countedTo, elapsedMs, durationMs } = this.timer;
    if (phase !== 'break' || countedTo === null) return null;
    const start = countedTo - elapsedMs;
    return { start, end: start + durationMs };
  }

  private credit(goalId: string | null, from: number, to: number): void {
    const goal = this.goals.find((g) => g.id === goalId);
    if (!goal) return;
    const days = (this.progress[goal.id] ??= {});
    for (const { day, ms } of splitByDay(from, to)) {
      const before = days[day];
      const after = G.addProgress(goal, before, ms);
      days[day] = after;
      this.unsaved.set(`${goal.id} ${day}`, { goalId: goal.id, day });
      if (after.met && !before?.met) this.accessories = G.earned(this.accessories, G.streak(goal, days, day));
    }
  }

  /** Writes everything that changes with time. */
  save(): void {
    this.ports.store.atomic(() => this.write());
    this.saved();
  }

  private write(): void {
    const { store } = this.ports;
    for (const { goalId, day } of this.unsaved.values()) {
      const p = this.progress[goalId]?.[day];
      if (p) store.saveProgress(goalId, day, p);
    }
    store.saveDoc('timer', this.timer);
    store.saveDoc('accessories', this.accessories);
  }

  private saved(): void {
    this.unsaved.clear();
    this.lastSave = this.ports.now();
  }

  /** Changes memory and disk together: if anything cannot be written, neither changes. */
  run(c: Command): CommandResult {
    this.tick();
    const undo = this.checkpoint();
    let result: CommandResult = { ok: false };
    try {
      this.ports.store.atomic(() => {
        const { phase } = this.timer;
        result = this.apply(c);
        // Moving on is a response to whatever was being shown.
        if (this.timer.phase !== phase) this.noticeSince = null;
        if (result.ok) this.write();
      });
    } catch (error) {
      undo();
      throw error;
    }
    if (result.ok) this.saved();
    return result;
  }

  private checkpoint(): () => void {
    const { settings, timer, posture, accessories, noticeSince } = this;
    const goals = [...this.goals];
    const tasks = [...this.tasks];
    const unsaved = new Map(this.unsaved);
    const progress = Object.fromEntries(Object.entries(this.progress).map(([id, days]) => [id, { ...days }]));
    return () => void Object.assign(this, { settings, timer, posture, accessories, noticeSince, goals, tasks, unsaved, progress });
  }

  private apply(c: Command): CommandResult {
    const now = this.ports.now();
    const { store } = this.ports;
    const ok: CommandResult = { ok: true };
    const no: CommandResult = { ok: false };

    switch (c.type) {
      case 'startTask': {
        const task = this.tasks.find((t) => t.id === c.id && t.doneDay === null);
        if (!task) return no;
        const minutes = this.goals.find((g) => g.id === task.goalId)?.focusMin ?? this.settings.focusMin;
        this.timer = T.startFocus(this.timer, now, { taskId: task.id, goalId: task.goalId, minutes });
        if (this.posture.upUntil !== null) this.posture = P.sitDown(now);
        return ok;
      }
      case 'pause':
        this.timer = T.pause(this.timer, 'user');
        return ok;
      case 'resume':
        this.timer = T.resume(this.timer, now);
        if (this.posture.upUntil !== null) this.posture = P.sitDown(now);
        return ok;
      case 'finishTask':
        return this.timer.phase === 'focus' && this.timer.taskId ? this.setDone(this.timer.taskId, true) : no;
      case 'startBreak':
        if (this.timer.phase !== 'breakReady') return no;
        this.timer = T.startBreak(this.timer, now, this.settings);
        return ok;
      case 'skipBreak':
        if (this.timer.phase !== 'break' && this.timer.phase !== 'breakReady') return no;
        this.timer = T.toChoosing(this.timer);
        return ok;
      case 'standUp':
        this.posture = P.standUp(now, this.settings);
        this.timer = T.pause(this.timer, 'standing');
        this.alertAnswered(now);
        return ok;
      case 'snooze':
        if (P.alertLevel(this.posture, now, this.settings) === 0) return no;
        this.posture = P.snooze(this.posture, now);
        this.alertAnswered(now);
        return ok;
      case 'seen':
        this.noticeSince = null;
        return ok;
      case 'addTask': {
        if (!isTitleValid(c.title)) return no;
        const goalId = this.goals.some((g) => g.id === c.goalId) ? c.goalId : null;
        const task: Task = { id: this.ports.newId(), title: c.title.trim(), goalId, createdDay: dayOf(now), doneDay: null };
        this.tasks.push(task);
        store.saveTask(task);
        return ok;
      }
      case 'toggleTask': {
        const task = this.tasks.find((t) => t.id === c.id);
        return task ? this.setDone(task.id, task.doneDay === null) : no;
      }
      case 'deleteTask':
        this.tasks = this.tasks.filter((t) => t.id !== c.id);
        store.deleteTask(c.id);
        this.dropTask(c.id);
        return ok;
      case 'addGoal': {
        const errors = G.validateGoal(c.goal);
        if (Object.keys(errors).length) return { ok: false, errors };
        const goal = G.createGoal(this.ports.newId(), c.goal, dayOf(now));
        this.goals.push(goal);
        store.saveGoal(goal);
        return ok;
      }
      case 'editGoal': {
        const i = this.goals.findIndex((g) => g.id === c.id);
        if (i < 0) return no;
        const errors = G.validateGoal(c.goal);
        if (Object.keys(errors).length) return { ok: false, errors };
        const goal = G.editGoal(this.goals[i]!, c.goal, dayOf(now));
        this.goals[i] = goal;
        store.saveGoal(goal);
        // Fewer minutes can mean that today is already met.
        if (this.progress[goal.id]?.[dayOf(now)]) this.recheck(goal, dayOf(now));
        return ok;
      }
      case 'deleteGoal':
        this.goals = this.goals.filter((g) => g.id !== c.id);
        this.tasks = this.tasks.map((t) => (t.goalId === c.id ? { ...t, goalId: null } : t));
        delete this.progress[c.id];
        for (const [key, v] of this.unsaved) if (v.goalId === c.id) this.unsaved.delete(key);
        if (this.timer.goalId === c.id) this.timer = { ...this.timer, goalId: null };
        store.deleteGoal(c.id);
        return ok;
      case 'setSettings':
        this.settings = mergeSettings(this.settings, c.patch);
        store.saveDoc('settings', this.settings);
        return ok;
    }
  }

  /** The alert already mentions a running break; a question it was hiding is still to be asked. */
  private alertAnswered(now: number): void {
    if (this.timer.phase === 'break') this.noticeSince = null;
    else this.restartNotice(now);
  }

  private recheck(goal: G.Goal, day: string): void {
    const days = this.progress[goal.id]!;
    days[day] = G.addProgress(goal, days[day], 0);
    this.unsaved.set(`${goal.id} ${day}`, { goalId: goal.id, day });
    this.accessories = G.earned(this.accessories, G.streak(goal, days, day));
  }

  private setDone(id: string, done: boolean): CommandResult {
    const i = this.tasks.findIndex((t) => t.id === id);
    if (i < 0) return { ok: false };
    const task: Task = { ...this.tasks[i]!, doneDay: done ? dayOf(this.ports.now()) : null };
    this.tasks[i] = task;
    this.ports.store.saveTask(task);
    if (done) this.dropTask(id);
    return { ok: true };
  }

  /** A task that is finished or deleted stops being the one in focus. */
  private dropTask(id: string): void {
    if (this.timer.phase === 'focus' && this.timer.taskId === id) this.timer = T.toChoosing(this.timer);
  }

  snapshot(): Snapshot {
    const now = this.ports.now();
    const today = dayOf(now);
    const monday = addDays(today, -weekday(today));
    const name = new Map(this.goals.map((g) => [g.id, g.name]));
    const { settings, timer, posture } = this;
    const due = posture.snoozedUntil ?? (posture.sittingSince ?? now) + settings.standEveryMin * 60_000;
    const reward = G.nextReward(this.accessories);
    const level = P.alertLevel(posture, now, settings);
    const notice = this.noticeLevel(now);
    return {
      today,
      settings,
      timer: {
        phase: timer.phase,
        elapsedMs: timer.elapsedMs,
        durationMs: timer.durationMs,
        running: timer.countedTo !== null,
        pauseReason: timer.pauseReason,
        longBreak: timer.longBreak,
        taskId: timer.taskId,
        title: this.tasks.find((t) => t.id === timer.taskId)?.title ?? null,
        goalId: timer.goalId,
      },
      posture: {
        level,
        sittingMs: posture.sittingSince === null ? 0 : now - posture.sittingSince,
        dueInMs: posture.sittingSince === null ? null : Math.max(0, due - now),
        upMs: posture.upUntil === null ? null : Math.max(0, posture.upUntil - now),
      },
      notice,
      centered: level === 2 || notice === 2,
      tasks: tasksFor(this.tasks, today, settings.carryOver).map((t) => ({
        id: t.id,
        title: t.title,
        goalId: t.goalId,
        goalName: (t.goalId && name.get(t.goalId)) || null,
        done: t.doneDay !== null,
        carried: t.createdDay < today,
      })),
      goals: this.goals.map((g) => {
        const days = this.progress[g.id] ?? {};
        return {
          id: g.id,
          name: g.name,
          minutes: g.minutes,
          focusMin: g.focusMin,
          days: G.currentDays(g),
          streak: G.streak(g, days, today),
          todayMs: days[today]?.ms ?? 0,
          plannedToday: G.isPlanned(g, today),
          week: Array.from({ length: 7 }, (_, i) => {
            const day = addDays(monday, i);
            return { planned: G.isPlanned(g, day), met: days[day]?.met ?? false };
          }),
        };
      }),
      accessories: this.accessories,
      reward: reward && { id: reward.id, days: reward.days },
    };
  }
}
