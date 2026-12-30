import { addDays, dayOf, splitByDay, weekday } from '../domain/day';
import * as G from '../domain/goals';
import * as P from '../domain/posture';
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from '../domain/settings';
import { isTitleValid, plannedMs, tasksFor, untimedMs, type Task } from '../domain/tasks';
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
  private unsavedTasks = new Set<string>();
  private lastTick: number;
  private lastSave: number;
  private asleepSince: number | null = null;
  /** Something ended, and the person has not responded to what comes next. */
  private notice = false;
  /** Standing time ended by itself, so nobody knows yet when the person sat down. */
  private returning = false;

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
  }

  private advance(now: number): void {
    this.lastTick = now;
    const counting = this.timer.breakAtMs !== null;
    const r = T.tick(this.timer, now, this.settings);
    this.timer = r.timer;
    if (r.focused) {
      this.credit(r.timer.goalId, r.focused.from, r.focused.to);
      this.spend(r.timer.taskId, r.focused.to - r.focused.from);
    }
    if (r.event === 'focusEnded') this.timer = { ...this.timer, held: this.hold(now, counting) };
    if (r.event) {
      this.notice = true;
      this.onEvent(r.event);
    }

    // Away until the person says otherwise, even if somebody else uses the computer.
    const idleMs = this.timer.phase === 'away' ? Infinity : this.ports.idleMs();
    const { working } = this.posture;
    const p = P.advance(this.posture, now, idleMs, this.settings, this.breakSpan());
    this.posture = p.posture;
    // Whoever was working all along has nothing to come back to.
    if (p.event === 'satDown' && !working) {
      this.returning = true;
      // The person may not be back yet, so focus waits for them.
      if (this.timer.pauseReason === 'standing') this.notice = true;
      this.timer = T.noLongerStanding(this.timer, 'user');
      if (this.timer.phase === 'choosing' || this.timer.phase === 'breakReady') this.notice = true;
    }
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
    for (const { day, ms } of splitByDay(from, to)) this.creditDay(goal, day, ms);
  }

  private creditDay(goal: G.Goal, day: string, ms: number): void {
    const days = (this.progress[goal.id] ??= {});
    const before = days[day];
    const after = G.addProgress(goal, before, ms);
    days[day] = after;
    this.unsaved.set(`${goal.id} ${day}`, { goalId: goal.id, day });
    if (after.met && !before?.met) this.accessories = G.earned(this.accessories, G.streak(goal, days, day));
  }

  private spend(taskId: string | null, ms: number): void {
    const i = this.tasks.findIndex((t) => t.id === taskId);
    if (i < 0) return;
    this.tasks[i] = { ...this.tasks[i]!, spentMs: this.tasks[i]!.spentMs + ms };
    this.unsavedTasks.add(this.tasks[i]!.id);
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
    for (const t of this.tasks) if (this.unsavedTasks.has(t.id)) store.saveTask(t);
    store.saveDoc('timer', this.timer);
    store.saveDoc('accessories', this.accessories);
  }

  private saved(): void {
    this.unsaved.clear();
    this.unsavedTasks.clear();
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
        // Whatever ended, what comes next is asked right away.
        if (this.timer.phase !== phase) this.notice = this.timer.phase === 'choosing';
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
    const { settings, timer, posture, accessories, notice, returning } = this;
    const goals = [...this.goals];
    const tasks = [...this.tasks];
    const unsaved = new Map(this.unsaved);
    const unsavedTasks = new Set(this.unsavedTasks);
    const progress = Object.fromEntries(Object.entries(this.progress).map(([id, days]) => [id, { ...days }]));
    return () => void Object.assign(this, { settings, timer, posture, accessories, notice, returning, goals, tasks, unsaved, unsavedTasks, progress });
  }

  private apply(c: Command): CommandResult {
    const now = this.ports.now();
    const { store } = this.ports;
    const ok: CommandResult = { ok: true };
    const no: CommandResult = { ok: false };

    switch (c.type) {
      case 'startTask': {
        const focus = this.focusOn(c.id, null, now);
        if (!focus) return no;
        this.timer = focus;
        this.notice = false;
        this.seated(now);
        return ok;
      }
      case 'startGoal': {
        const focus = this.focusOn(null, c.id, now);
        if (!focus) return no;
        this.timer = focus;
        this.notice = false;
        this.seated(now);
        return ok;
      }
      case 'pause':
        this.timer = T.pause(this.timer, 'user');
        return ok;
      case 'resume':
        this.timer = T.resume(this.timer, now);
        this.notice = false;
        this.seated(now);
        return ok;
      case 'finishTask':
        return this.timer.phase === 'focus' && this.timer.taskId ? this.setDone(this.timer.taskId, true) : no;
      case 'cancel':
        if (this.timer.phase !== 'focus') return no;
        this.timer = T.toChoosing(this.timer);
        return ok;
      case 'leave':
        if (this.timer.phase === 'away') return no;
        this.timer = T.leave(this.timer, now);
        this.posture = P.leave();
        this.returning = false;
        this.notice = false;
        return ok;
      case 'back': {
        if (this.timer.phase !== 'away') return no;
        const { held } = this.timer;
        // Focus starts afresh, so its next break does too.
        this.timer = (held && this.focusOn(held.taskId, held.goalId, now)) ?? T.toChoosing(this.timer);
        this.posture = P.sitDown(now);
        return ok;
      }
      case 'takeBreak':
        if (this.timer.phase !== 'focus') return no;
        this.timer = T.startBreak({ ...this.timer, held: this.hold(now, this.timer.breakAtMs !== null) }, now, this.settings);
        this.notice = false;
        return ok;
      case 'startBreak':
        if (this.timer.phase !== 'breakReady') return no;
        this.timer = T.startBreak(this.timer, now, this.settings);
        return ok;
      case 'skipBreak':
        if (this.timer.phase !== 'break' && this.timer.phase !== 'breakReady') return no;
        this.timer = T.resume(T.afterBreak(this.timer), now);
        this.seated(now);
        return ok;
      case 'standUp':
        this.posture = P.standUp(now, this.settings);
        this.returning = false;
        this.timer = T.pause(this.timer, 'standing');
        // Getting up is the break that was waiting.
        if (this.timer.phase === 'breakReady') this.timer = T.startBreak(this.timer, now, this.settings);
        this.alertAnswered();
        return ok;
      case 'workStanding': {
        const { phase } = this.timer;
        const resting = phase === 'break' || phase === 'breakReady';
        if (phase !== 'focus' && !resting) return no;
        this.posture = P.workStanding(this.posture, now, this.settings);
        this.returning = false;
        // Working instead of resting skips the break.
        this.timer = T.resume(resting ? T.afterBreak(this.timer) : this.timer, now);
        this.notice = false;
        return ok;
      }
      case 'snooze':
        if (!P.isAlerting(this.posture)) return no;
        this.posture = P.snooze(this.posture, now);
        this.alertAnswered();
        return ok;
      case 'sitDown':
        if (this.posture.upUntil !== null && !this.posture.working && this.timer.phase !== 'break') this.notice = true;
        if (P.isAlerting(this.posture)) this.alertAnswered();
        if (this.timer.pauseReason === 'standing') {
          this.timer = T.resume(this.timer, now);
          this.notice = false;
        }
        this.posture = P.sitDown(now);
        this.returning = false;
        return ok;
      case 'seen':
        this.notice = false;
        this.seated(now);
        return ok;
      case 'addTask': {
        if (!isTitleValid(c.title)) return no;
        const goalId = this.goals.some((g) => g.id === c.goalId) ? c.goalId : null;
        const task: Task = { id: this.ports.newId(), title: c.title.trim(), goalId, createdDay: dayOf(now), doneDay: null, minutes: c.minutes ?? null, spentMs: 0, addedMs: 0 };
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
        if (this.timer.goalId === c.id) {
          if (this.timer.held?.taskId === null) this.timer = { ...this.timer, held: null };
          else if (this.timer.held) this.timer = { ...this.timer, held: { ...this.timer.held, goalId: null } };
          const alone = this.timer.phase === 'focus' && this.timer.taskId === null;
          this.timer = alone ? T.toChoosing(this.timer) : { ...this.timer, goalId: null };
        }
        store.deleteGoal(c.id);
        return ok;
      case 'setSettings':
        this.settings = mergeSettings(this.settings, c.patch);
        store.saveDoc('settings', this.settings);
        return ok;
    }
  }

  /** Answering after standing means being back in the chair, unless the person works on their feet. */
  private seated(now: number): void {
    if (this.posture.working) return;
    if (this.posture.upUntil !== null || this.returning) this.posture = P.sitDown(now);
    this.returning = false;
  }

  /** The alert already mentions a running break; a question it was hiding is still to be asked. */
  private alertAnswered(): void {
    if (this.timer.phase === 'break') this.notice = false;
  }

  /** Focus on a task, or on a goal itself, for as long as it needs today. */
  private focusOn(taskId: string | null, goalId: string | null, now: number): T.Timer | null {
    const task = this.tasks.find((t) => t.id === taskId && t.doneDay === null);
    const goal = this.goals.find((g) => g.id === (task ? task.goalId : goalId));
    const focusMin = goal?.focusMin ?? this.settings.focusMin;
    if (task) {
      const target = { taskId: task.id, goalId: task.goalId };
      const minutes = Math.ceil(plannedMs(task) / 60_000);
      // With a length it runs through, as a meeting does. Without one it counts up from the time it has.
      return T.startFocus(this.timer, now, minutes ? { ...target, minutes } : { ...target, minutes: 0, elapsedMs: task.spentMs, breakAfterMin: focusMin });
    }
    if (taskId !== null || !goal) return null;
    const left = Math.ceil(this.today(goal, dayOf(now)).leftMs / 60_000);
    return T.startFocus(this.timer, now, { taskId: null, goalId: goal.id, minutes: Math.min(focusMin, left || Infinity) });
  }

  /** What to go on with after a break, or nothing if it already had all its time. */
  private hold(now: number, counting: boolean): T.Timer | null {
    const { taskId, goalId } = this.timer;
    const task = this.tasks.find((t) => t.id === taskId);
    const goal = this.goals.find((g) => g.id === goalId);
    const complete = task ? !counting && plannedMs(task) === 0 : !goal || this.today(goal, dayOf(now)).leftMs === 0;
    const focus = complete ? null : this.focusOn(taskId, goalId, now);
    return focus && T.pause(focus, 'break');
  }

  /** Pending tasks of the goal take their part of the day; the rest is for the goal itself. */
  private today(goal: G.Goal, day: string): { todayMs: number; leftMs: number; inTasksMs: number } {
    const todayMs = this.progress[goal.id]?.[day]?.ms ?? 0;
    const own = tasksFor(this.tasks, day, this.settings.carryOver).filter((t) => t.goalId === goal.id);
    const inTasksMs = own.reduce((sum, t) => sum + plannedMs(t), 0);
    return { todayMs, inTasksMs, leftMs: Math.max(0, goal.minutes * 60_000 - todayMs - inTasksMs) };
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
    const before = this.tasks[i]!;
    if (done === (before.doneDay !== null)) return { ok: true };
    const goal = this.goals.find((g) => g.id === before.goalId);
    const day = before.doneDay ?? dayOf(this.ports.now());
    const timed = this.timer.phase === 'focus' && this.timer.taskId === id;
    const addedMs = done && goal && !timed ? untimedMs(before) : 0;
    if (goal && addedMs > 0) this.creditDay(goal, day, addedMs);
    if (goal && before.addedMs > 0) {
      const days = (this.progress[goal.id] ??= {});
      days[day] = G.removeProgress(goal, days[day], before.addedMs);
      this.unsaved.set(`${goal.id} ${day}`, { goalId: goal.id, day });
    }
    const task: Task = { ...before, doneDay: done ? day : null, addedMs };
    this.tasks[i] = task;
    this.ports.store.saveTask(task);
    if (done) this.dropTask(id);
    return { ok: true };
  }

  /** A task that is finished or deleted stops being the one in focus. */
  private dropTask(id: string): void {
    if (this.timer.phase === 'focus' && this.timer.taskId === id) this.timer = T.toChoosing(this.timer);
    if (this.timer.held?.taskId === id) this.timer = { ...this.timer, held: null };
  }

  private titleOf({ taskId, goalId }: T.Timer): string | null {
    return (taskId ? this.tasks.find((t) => t.id === taskId)?.title : this.goals.find((g) => g.id === goalId)?.name) ?? null;
  }

  private breakInMs(): number | null {
    const { phase, taskId, durationMs, elapsedMs, breakAtMs } = this.timer;
    if (phase !== 'focus') return null;
    if (breakAtMs) return breakAtMs - elapsedMs;
    return taskId === null ? durationMs - elapsedMs : null;
  }

  snapshot(): Snapshot {
    const now = this.ports.now();
    const today = dayOf(now);
    const monday = addDays(today, -weekday(today));
    const name = new Map(this.goals.map((g) => [g.id, g.name]));
    const { settings, timer, posture } = this;
    const due = posture.snoozedUntil ?? (posture.sittingSince ?? now) + settings.standEveryMin * 60_000;
    const reward = G.nextReward(this.accessories);
    const alert = P.isAlerting(posture);
    // The stand-up alert goes first, and nobody is asked anything while walking.
    const notice = this.notice && !alert && (posture.upUntil === null || posture.working);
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
        breakInMs: this.breakInMs(),
        held: timer.held && this.titleOf(timer.held),
        taskId: timer.taskId,
        title: this.titleOf(timer),
        goalId: timer.goalId,
      },
      posture: {
        alert,
        sittingMs: posture.sittingSince === null ? 0 : now - posture.sittingSince,
        dueInMs: posture.sittingSince === null ? null : Math.max(0, due - now),
        upMs: posture.upUntil === null ? null : Math.max(0, posture.upUntil - now),
        working: posture.working,
      },
      notice,
      centered: alert || notice || timer.phase === 'away',
      tasks: tasksFor(this.tasks, today, settings.carryOver).map((t) => ({
        id: t.id,
        title: t.title,
        goalId: t.goalId,
        goalName: (t.goalId && name.get(t.goalId)) || null,
        done: t.doneDay !== null,
        minutes: t.minutes,
        spentMs: t.spentMs,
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
          ...this.today(g, today),
          plannedToday: G.isPlanned(g, today),
          week: Array.from({ length: 7 }, (_, i) => {
            const day = addDays(monday, i);
            return { planned: G.isPlanned(g, day), met: days[day]?.met ?? false, percent: G.dayPercent(g, days[day]) };
          }),
        };
      }),
      accessories: this.accessories,
      reward: reward && { id: reward.id, days: reward.days },
    };
  }
}
