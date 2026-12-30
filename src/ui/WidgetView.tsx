import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import type { SimpleAction } from '../application/commands';
import type { Anchor } from '../shared/api';
import { clock, countdown, minutes, stopwatch, useApp } from './app-context';
import { Animal, type Pose } from './components/Animal';
import { Icon } from './components/Icon';
import { Island } from './components/Island';
import { NewTaskForm } from './components/NewTaskForm';
import { GLIDE_MS, glideAt, LONGEST_FRAME_MS, reducedMotion } from './motion';
import { chime } from './sound';

const OPEN_DELAY = 200;
const CLOSE_DELAY = 300;
const DRAG_FROM = 4;

const run = (type: SimpleAction) => () => void window.api.run({ type });

function Bar({ value, tone }: { value: number; tone: string }) {
  return (
    <div className={`bar ${tone}`}>
      <div style={{ width: `${Math.min(100, value * 100)}%` }} />
    </div>
  );
}

function Friend({ pose, width }: { pose: Pose; width: number }) {
  const { s } = useApp();
  return (
    <span className="friend">
      <Animal kind={s.settings.companion} pose={pose} width={width} wears={s.accessories} />
    </span>
  );
}

function SettingsButton() {
  const { t } = useApp();
  return (
    <button type="button" className="gear" aria-label={t('openSettings')} onClick={() => window.api.open('settings')}>
      <Icon name="sliders" size={22} />
    </button>
  );
}

function TasksRow() {
  const { s, t } = useApp();
  const done = s.tasks.filter((x) => x.done).length;
  return (
    <button type="button" className="tasks-row" onClick={() => window.api.open('tasks')}>
      <Icon name="list" />
      <span>{t('tasks')}</span>
      <span className="count">{t('doneCount', { done, total: s.tasks.length })}</span>
      <Icon name="next" size={18} />
    </button>
  );
}

function LeaveButton() {
  const { t } = useApp();
  return <button type="button" className="btn small" onClick={run('leave')}>{t('leave')}</button>;
}

/** Sitting time, and leaving the computer. */
function SeatRow() {
  const { s, t } = useApp();
  const { dueInMs, upMs } = s.posture;
  const seat = upMs !== null ? `${t('standing')}: ${countdown(upMs)}` : dueInMs === null ? t('away') : t('standIn', { n: Math.ceil(dueInMs / 60_000) });
  return (
    <>
      <div className="row">
        <span className="soft">{seat}</span>
        <button type="button" className="btn small" title={t('satDownHow')} onClick={run('sitDown')}>{t('satDown')}</button>
      </div>
      <LeaveButton />
    </>
  );
}

function usePauseText() {
  const { s, t } = useApp();
  const why = s.timer.pauseReason;
  if (why === 'sleep') return t('pausedSleep');
  if (why === 'restored') return t('pausedRestored');
  if (why === 'standing') return t('pausedStanding');
  return t('paused');
}

function FocusCard() {
  const { s, t } = useApp();
  const { timer } = s;
  const goal = s.goals.find((g) => g.id === timer.goalId);
  const paused = usePauseText();
  return (
    <section className="card">
      <SettingsButton />
      <div className="head">
        <Friend pose="sit" width={84} />
        <div className="head-text">
          <div className="title">{timer.title}</div>
          <div className="time">
            <strong>{timer.durationMs ? clock(timer.elapsedMs) : stopwatch(timer.elapsedMs)}</strong>
            <span>{timer.durationMs ? t('of', { n: minutes(timer.durationMs) }) : timer.elapsedMs < 3_600_000 && t('spentSoFar')}</span>
          </div>
        </div>
      </div>
      {timer.durationMs > 0 && <Bar value={timer.elapsedMs / timer.durationMs} tone="mint" />}
      <div className="row">
        <div className="facts">
          <span className="streak">
            {goal && <Icon name="flame" size={18} />}
            {goal ? t(goal.streak === 1 ? 'streakOne' : 'streakMany', { n: goal.streak }) : t('noGoal')}
          </span>
          {!timer.running && <span className="soft">{paused}</span>}
        </div>
        <div className="actions">
          <button type="button" className="round" aria-label={t(timer.running ? 'pause' : 'resume')} onClick={run(timer.running ? 'pause' : 'resume')}>
            <Icon name={timer.running ? 'pause' : 'play'} />
          </button>
          <button type="button" className="round" aria-label={t('cancelFocus')} title={t('cancelFocus')} onClick={run('cancel')}>
            <Icon name="close" />
          </button>
          {timer.taskId && (
            <button type="button" className="round primary" aria-label={t('finish')} title={t('finish')} onClick={run('finishTask')}>
              <Icon name="check" />
            </button>
          )}
        </div>
      </div>
      <div className="row">
        <span className="soft">{timer.breakInMs === null ? t('breakAnytime') : t('breakIn', { n: Math.ceil(timer.breakInMs / 60_000) })}</span>
        <button type="button" className="btn small" onClick={run('takeBreak')}>{t('takeBreak')}</button>
      </div>
      <SeatRow />
      <TasksRow />
    </section>
  );
}

/** A break or standing time ended: the person decides whether to go on. */
function BackCard() {
  const { s, t } = useApp();
  const { timer } = s;
  return (
    <section className="card large" role="alert">
      <div className="head">
        <Friend pose="sit" width={150} />
        <div className="head-text">
          <h1 className="question">{t('goOn')}</h1>
          <p className="soft">{`${timer.title}, ${timer.durationMs ? `${clock(timer.elapsedMs)} ${t('of', { n: minutes(timer.durationMs) })} ${t('min')}` : stopwatch(timer.elapsedMs)}`}</p>
        </div>
      </div>
      <div className="actions">
        <button type="button" className="btn primary" onClick={run('resume')}>{t('resume')}</button>
        <button type="button" className="btn" onClick={run('cancel')}>{t('other')}</button>
      </div>
    </section>
  );
}

function BreakCard({ large }: { large: boolean }) {
  const { s, t } = useApp();
  const { timer } = s;
  const waiting = timer.phase === 'breakReady';
  return (
    <section className={large ? 'card large' : 'card'} role={large ? 'alert' : undefined}>
      {!large && <SettingsButton />}
      <div className="head">
        <Friend pose="sleep" width={large ? 230 : 104} />
        <div className="head-text">
          <div className="title">{t(waiting ? 'breakReady' : timer.longBreak ? 'longBreak' : 'shortBreak')}</div>
          {!waiting && (
            <div className="time">
              <strong>{countdown(timer.durationMs - timer.elapsedMs)}</strong>
            </div>
          )}
          {timer.held && <div className="soft held">{t('onHold', { name: timer.held })}</div>}
        </div>
      </div>
      {!waiting && <Bar value={timer.elapsedMs / timer.durationMs} tone="blue" />}
      <div className="row">
        <span className="soft">{t('lookAway')}</span>
        <div className="actions">
          {waiting && <button type="button" className="btn primary" onClick={run('startBreak')}>{t('startBreak')}</button>}
          {large && !waiting && <button type="button" className="btn primary" onClick={run('seen')}>{t('gotIt')}</button>}
          <button type="button" className="btn" onClick={run('skipBreak')}>{t('skip')}</button>
        </div>
      </div>
      {!large && <SeatRow />}
      {!large && <TasksRow />}
    </section>
  );
}

type Filter = 'all' | 'goals' | 'tasks';

function ChoosingCard({ large, filter, onFilter }: { large: boolean; filter: Filter; onFilter: (f: Filter) => void }) {
  const { s, t } = useApp();
  const pending = s.tasks.filter((x) => !x.done);
  const goals = s.goals.filter((g) => g.plannedToday && g.leftMs > 0);
  const total = pending.length + goals.length;
  // With only one kind there is nothing to tell apart.
  const both = pending.length > 0 && goals.length > 0;
  const shows = (kind: Filter) => !both || filter === 'all' || filter === kind;
  return (
    <section className={large ? 'card large' : 'card'} role={large ? 'alert' : undefined}>
      {!large && <SettingsButton />}
      <div className="head">
        <Friend pose="sit" width={large ? 120 : 56} />
        <h1 className="question">{t('whatNextLong')}</h1>
      </div>
      {both && (
        <div className="filters" role="group" aria-label={t('show')}>
          {([['all', total], ['goals', goals.length], ['tasks', pending.length]] as const).map(([kind, n]) => (
            <button type="button" key={kind} className="btn small" aria-pressed={filter === kind} onClick={() => onFilter(kind)}>
              {t(kind)} {n}
            </button>
          ))}
        </div>
      )}
      {total === 0 ? (
        <>
          <p className="soft">{t('noTasks')}</p>
          <NewTaskForm />
        </>
      ) : (
        // Its height is that of the whole list, so filtering does not move the card.
        <div className="choices" style={{ '--count': total } as CSSProperties}>
          {shows('goals') && goals.map((g) => (
            <button type="button" key={g.id} className="choice" onClick={() => void window.api.run({ type: 'startGoal', id: g.id })}>
              <span className="choice-text">
                <b>{g.name}</b>
                <span className="soft">
                  {`${t('goal')}, `}
                  {g.inTasksMs > 0
                    ? t('leftAndTasks', { n: Math.ceil(g.leftMs / 60_000), m: Math.ceil(g.inTasksMs / 60_000) })
                    : t('minLeft', { n: Math.ceil(g.leftMs / 60_000) })}
                </span>
              </span>
              <span className="streak">
                <Icon name="flame" size={18} />
                {g.streak}
              </span>
            </button>
          ))}
          {shows('tasks') && pending.map((task) => {
            const goal = s.goals.find((g) => g.id === task.goalId);
            const facts = [goal?.name ?? t('noGoal')];
            if (task.minutes !== null) facts.push(t('minutes', { n: task.minutes }));
            if (task.spentMs >= 60_000) facts.push(t('spent', { n: minutes(task.spentMs) }));
            else if (task.minutes === null) facts.push(t('countsTime'));
            return (
              <button type="button" key={task.id} className="choice" onClick={() => void window.api.run({ type: 'startTask', id: task.id })}>
                <span className="choice-text">
                  <b>{task.title}</b>
                  <span className="soft">{facts.join(', ')}</span>
                </span>
                {goal && (
                  <span className="streak">
                    <Icon name="flame" size={18} />
                    {goal.streak}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {large ? (
        <div className="actions halves">
          <button type="button" className="btn" onClick={run('seen')}>{t('notNow')}</button>
          <button type="button" className="btn" onClick={run('leave')}>{t('leave')}</button>
        </div>
      ) : (
        <><SeatRow /><TasksRow /></>
      )}
    </section>
  );
}

/** It waits in the center, to be found on return. */
function AwayCard() {
  const { s, t } = useApp();
  const { timer } = s;
  return (
    <section className="card large">
      <div className="head">
        <Friend pose="sleep" width={230} />
        <div className="head-text">
          <div className="title">{t('gone')}</div>
          <div className="time"><strong>{stopwatch(timer.elapsedMs)}</strong></div>
          {timer.held && <div className="soft held">{t('onHold', { name: timer.held })}</div>}
        </div>
      </div>
      <p className="soft">{t('goneHow')}</p>
      <button type="button" className="btn primary" onClick={run('back')}>{t('back')}</button>
    </section>
  );
}

function AlertCard() {
  const { s, t } = useApp();
  const { timer } = s;
  // When a break coincides, the choice is to rest or to go on working on their feet.
  const resting = timer.phase === 'break' || timer.phase === 'breakReady';
  return (
    <section className="card amber large" role="alert">
      <Friend pose="stretch" width={280} />
      <h1>{t('alertCenter')}</h1>
      <p>{t('alertHow', { n: minutes(s.posture.sittingMs), m: s.settings.stayUpMin })}</p>
      {timer.phase === 'break' && (
        <p>{`${t(timer.longBreak ? 'longBreak' : 'shortBreak')}: ${countdown(timer.durationMs - timer.elapsedMs)}`}</p>
      )}
      <div className="actions">
        <button type="button" className="btn dark" onClick={run('standUp')}>{t(resting ? 'takeBreak' : 'imUp')}</button>
        {(resting || timer.phase === 'focus') && <button type="button" className="btn dark" onClick={run('workStanding')}>{t('workStanding')}</button>}
        <button type="button" className="btn on-amber" onClick={run('snooze')}>{t('snooze')}</button>
        <button type="button" className="btn on-amber" onClick={run('sitDown')}>{t('satDownNow')}</button>
      </div>
    </section>
  );
}

function StandingCard() {
  const { s, t } = useApp();
  return (
    <section className="card">
      <SettingsButton />
      <div className="head">
        <Friend pose="stretch" width={112} />
        <div className="head-text">
          <div className="title">{t('standing')}</div>
          <div className="time"><strong>{countdown(s.posture.upMs ?? 0)}</strong></div>
        </div>
      </div>
      <p className="soft">{t('standingHow')}</p>
      {s.timer.phase === 'focus' && <button type="button" className="btn primary" onClick={run('workStanding')}>{t('workStanding')}</button>}
      <button type="button" className="btn" onClick={run('sitDown')}>{t('satDownNow')}</button>
      <LeaveButton />
      <TasksRow />
    </section>
  );
}

function Pill({ onOpen }: { onOpen: () => void }) {
  const { s, t } = useApp();
  const { timer, posture } = s;
  let pose: Pose = 'sit';
  let title = timer.title ?? '';
  let value = timer.durationMs ? clock(timer.elapsedMs) : stopwatch(timer.elapsedMs);
  let tone = 'mint';
  let progress = timer.durationMs ? timer.elapsedMs / timer.durationMs : 0;

  if (posture.upMs !== null && !posture.working) {
    [pose, title, value, progress] = ['stretch', t('standing'), countdown(posture.upMs), 1 - posture.upMs / (s.settings.stayUpMin * 60_000)];
  } else if (timer.phase === 'break') {
    [pose, title, value, tone] = ['sleep', t(timer.longBreak ? 'longBreak' : 'shortBreak'), countdown(timer.durationMs - timer.elapsedMs), 'blue'];
  } else if (timer.phase === 'breakReady') {
    [pose, title, value, tone, progress] = ['sleep', t('breakReady'), t('startBreak'), 'ask', 0];
  } else if (timer.phase === 'choosing') {
    const pending = s.tasks.filter((x) => !x.done).length;
    [title, value, tone, progress] = [`${t('tasks')}: ${pending}`, t('whatNext'), 'ask', 0];
  } else if (!timer.running) {
    [title, tone] = [`${t('paused')} · ${title}`, 'paused'];
  }
  const long = value.length > 8;
  return (
    <button type="button" className={`pill ${tone}`} aria-label={`${t('expand')}: ${title}, ${value}`} onClick={onOpen}>
      <Friend pose={pose} width={pose === 'sit' ? 44 : pose === 'sleep' ? 52 : 60} />
      <span className="pill-text">
        <span className="pill-title">{title}</span>
        <span className={long ? 'pill-value long' : 'pill-value'}>{value}</span>
      </span>
      <span className="pill-progress" style={{ width: `${Math.min(100, progress * 100)}%` }} />
    </button>
  );
}

export function WidgetView() {
  const { s } = useApp();
  const [anchor, setAnchor] = useState<Anchor>({ h: 'right', v: 'top' });
  const [hover, setHover] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; moving: boolean } | null>(null);
  const hoverTimer = useRef(0);
  const gliding = useRef(false);
  const sound = useRef(s.settings.sound);
  sound.current = s.settings.sound;

  useEffect(() => {
    void window.api.anchor().then(setAnchor);
    return window.api.onAnchor(setAnchor);
  }, []);

  useEffect(() => {
    return window.api.onEvent((event) => {
      if (sound.current) chime(event);
    });
  }, []);

  // The window lets clicks through; it only takes them while the pointer is over the widget.
  // Changing place starts over, because the widget is no longer under the pointer.
  useEffect(() => {
    let over = false;
    window.api.setInteractive(false);
    setHover(false);
    const update = (now: boolean) => {
      // A card that is passing under the pointer must not take a click.
      if (drag.current || gliding.current || now === over) return;
      over = now;
      window.api.setInteractive(now);
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = window.setTimeout(() => {
        // Keep the card open while something is being typed in it.
        const typing = document.hasFocus() && document.activeElement instanceof HTMLInputElement;
        if (now || !typing) setHover(now);
      }, now ? OPEN_DELAY : CLOSE_DELAY);
    };
    const move = (e: MouseEvent) => {
      // The button was released outside of the window, where nobody could report it.
      if (e.buttons === 0 && !drag.current?.moving) drag.current = null;
      update(surface.current?.contains(e.target as Node) ?? false);
    };
    const leave = () => update(false);
    const blur = () => !over && setHover(false);
    document.addEventListener('mousemove', move);
    document.documentElement.addEventListener('mouseleave', leave);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('mousemove', move);
      document.documentElement.removeEventListener('mouseleave', leave);
      window.removeEventListener('blur', blur);
      window.clearTimeout(hoverTimer.current);
    };
  }, [s.centered]);

  /** The size it is heading to, in case it is still stretching. */
  function cardSize() {
    const { offsetWidth: width, offsetHeight: height } = surface.current!.querySelector<HTMLElement>('.content:not(.leaving)')!;
    return { width, height };
  }
  function down(e: PointerEvent) {
    if (e.button !== 0 || (e.target as Element).closest('input, select')) return;
    drag.current = { x: e.screenX, y: e.screenY, moving: false };
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (e.buttons === 0) return up();
    if (!d.moving) {
      if (Math.hypot(e.screenX - d.x, e.screenY - d.y) < DRAG_FROM) return;
      d.moving = true;
      window.clearTimeout(hoverTimer.current);
      surface.current?.setPointerCapture(e.pointerId);
      window.api.dragStart();
    }
    window.api.dragMove();
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d?.moving || !surface.current) return;
    window.api.dragEnd(cardSize());
    // The release after a drag is not a click on the button below.
    const stop = (e: MouseEvent) => e.stopPropagation();
    window.addEventListener('click', stop, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }));
  }

  const open = hover || s.centered || !s.settings.collapse;
  const { notice: large, posture } = s;
  let id: string;
  let content: ReactNode;
  if (!open) [id, content] = ['pill', <Pill onOpen={() => setHover(true)} />];
  else if (posture.alert) [id, content] = ['alert', <AlertCard />];
  else if (s.timer.phase === 'away') [id, content] = ['away', <AwayCard />];
  else if (posture.upMs !== null && !posture.working) [id, content] = ['standing', <StandingCard />];
  else if (s.timer.phase === 'focus') [id, content] = large ? ['back', <BackCard />] : ['focus', <FocusCard />];
  else if (s.timer.phase === 'choosing') [id, content] = [large ? 'choosing-large' : 'choosing', <ChoosingCard large={large} filter={filter} onFilter={setFilter} />];
  else [id, content] = [large ? 'break-large' : 'break', <BreakCard large={large} />];

  // The window crosses the screen while the island stretches, so both read as one movement.
  const spot = s.centered ? id : 'corner';
  const lastSpot = useRef('corner');
  useLayoutEffect(() => {
    if (spot === lastSpot.current) return;
    lastSpot.current = spot;
    window.api.glideTo(spot === 'corner' ? null : cardSize());
    if (reducedMotion()) return window.api.glideStep(1);
    let t = 0;
    let last = performance.now();
    let frame = 0;
    const step = () => {
      const now = performance.now();
      // After a hiccup it goes on from where it was instead of jumping ahead.
      t = Math.min(1, t + Math.min(now - last, LONGEST_FRAME_MS) / GLIDE_MS);
      last = now;
      window.api.glideStep(glideAt(t));
      gliding.current = t < 1;
      if (t < 1) frame = requestAnimationFrame(step);
    };
    gliding.current = true;
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      gliding.current = false;
    };
  }, [spot]);

  return (
    <div className="stage" data-h={anchor.h} data-v={anchor.v}>
      <Island id={id} compact={!open} amber={posture.alert} shell={surface} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {content}
      </Island>
    </div>
  );
}
