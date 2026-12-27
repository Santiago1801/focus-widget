import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { SimpleAction } from '../application/commands';
import type { Anchor } from '../shared/api';
import { clock, countdown, minutes, useApp } from './app-context';
import { Animal, type Pose } from './components/Animal';
import { Icon } from './components/Icon';
import { Island } from './components/Island';
import { NewTaskForm } from './components/NewTaskForm';
import { chime } from './sound';

const OPEN_DELAY = 200;
const CLOSE_DELAY = 300;
/** How long the next-task question stays open by itself after a break. */
const ASK_FOR = 10_000;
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
  const { timer, posture } = s;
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
            <strong>{clock(timer.elapsedMs)}</strong>
            <span>{t('of', { n: minutes(timer.durationMs) })}</span>
          </div>
        </div>
      </div>
      <Bar value={timer.elapsedMs / timer.durationMs} tone="mint" />
      <div className="row">
        <div className="facts">
          <span className="streak">
            {goal && <Icon name="flame" size={18} />}
            {goal ? t(goal.streak === 1 ? 'streakOne' : 'streakMany', { n: goal.streak }) : t('noGoal')}
          </span>
          <span className="soft">
            {timer.running
              ? posture.dueInMs !== null && t('standIn', { n: Math.ceil(posture.dueInMs / 60_000) })
              : paused}
          </span>
        </div>
        <div className="actions">
          <button type="button" className="round" aria-label={t(timer.running ? 'pause' : 'resume')} onClick={run(timer.running ? 'pause' : 'resume')}>
            <Icon name={timer.running ? 'pause' : 'play'} />
          </button>
          <button type="button" className="round primary" aria-label={t('finish')} onClick={run('finishTask')}>
            <Icon name="check" />
          </button>
        </div>
      </div>
      <TasksRow />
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
      {!large && <TasksRow />}
    </section>
  );
}

function ChoosingCard({ large }: { large: boolean }) {
  const { s, t } = useApp();
  const pending = s.tasks.filter((x) => !x.done);
  return (
    <section className={large ? 'card large' : 'card'} role={large ? 'alert' : undefined}>
      {!large && <SettingsButton />}
      <div className="head">
        <Friend pose="sit" width={large ? 120 : 56} />
        <h1 className="question">{t('whatNextLong')}</h1>
      </div>
      {pending.length === 0 ? (
        <>
          <p className="soft">{t('noTasks')}</p>
          <NewTaskForm />
        </>
      ) : (
        <div className="choices">
          {pending.slice(0, 3).map((task) => {
            const goal = s.goals.find((g) => g.id === task.goalId);
            const left = goal ? Math.ceil((goal.minutes * 60_000 - goal.todayMs) / 60_000) : 0;
            return (
              <button type="button" key={task.id} className="choice" onClick={() => void window.api.run({ type: 'startTask', id: task.id })}>
                <span className="choice-text">
                  <b>{task.title}</b>
                  <span className="soft">{goal ? `${goal.name}, ${left > 0 ? t('minLeft', { n: left }) : t('goalMet')}` : t('noGoal')}</span>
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
      {large ? <button type="button" className="btn" onClick={run('seen')}>{t('notNow')}</button> : <TasksRow />}
    </section>
  );
}

/** In the corner it opens on hover; in the center it is large. */
function AlertCard({ large }: { large: boolean }) {
  const { s, t } = useApp();
  const { timer } = s;
  return (
    <section className={large ? 'card amber large' : 'card amber'} role="alert">
      <Friend pose="stretch" width={large ? 280 : 170} />
      <h1>{t('alertCenter')}</h1>
      <p>
        {large
          ? t('alertHow', { n: minutes(s.posture.sittingMs), m: s.settings.stayUpMin })
          : t('sitting', { n: minutes(s.posture.sittingMs) })}
      </p>
      {timer.phase === 'break' && (
        <p>{`${t(timer.longBreak ? 'longBreak' : 'shortBreak')}: ${countdown(timer.durationMs - timer.elapsedMs)}`}</p>
      )}
      <div className="actions">
        <button type="button" className="btn dark" onClick={run('standUp')}>{t('imUp')}</button>
        <button type="button" className="btn on-amber" onClick={run('snooze')}>{t('snooze')}</button>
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
      {s.timer.phase === 'focus' && (
        <button type="button" className="btn" onClick={run('resume')}>{t('resume')}</button>
      )}
      <TasksRow />
    </section>
  );
}

function Pill({ onOpen }: { onOpen: () => void }) {
  const { s, t } = useApp();
  const { timer, posture } = s;
  let pose: Pose = 'sit';
  let title = timer.title ?? '';
  let value = clock(timer.elapsedMs);
  let tone = 'mint';
  let progress = timer.durationMs ? timer.elapsedMs / timer.durationMs : 0;

  if (posture.level > 0) {
    [pose, title, value, tone, progress] = ['stretch', t('sitting', { n: minutes(posture.sittingMs) }), t('standUp'), 'amber', 0];
  } else if (posture.upMs !== null) {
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
  const [anchor, setAnchor] = useState<Anchor>({ h: 'right', v: 'top', centered: false });
  const [hover, setHover] = useState(false);
  const [asking, setAsking] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; moving: boolean } | null>(null);
  const hoverTimer = useRef(0);
  const sound = useRef(s.settings.sound);
  sound.current = s.settings.sound;
  const notice = useRef(s.notice);
  notice.current = s.notice;
  /** In the corner, looking at the widget is enough. In the center it takes an answer. */
  const seen = () => void (notice.current === 1 && window.api.run({ type: 'seen' }));

  useEffect(() => {
    void window.api.anchor().then(setAnchor);
    return window.api.onAnchor(setAnchor);
  }, []);

  useEffect(() => {
    return window.api.onEvent((event) => {
      if (sound.current) chime(event);
      if (event === 'breakEnded') setAsking(true);
    });
  }, []);

  // The question waits for an alert or for the person to be back, then stays for a moment.
  const { level, upMs } = s.posture;
  const busy = level > 0 || upMs !== null;
  const focusing = s.timer.phase === 'focus';
  useEffect(() => {
    if (!asking || busy) return;
    if (focusing) return setAsking(false);
    const timer = window.setTimeout(() => setAsking(false), ASK_FOR);
    return () => window.clearTimeout(timer);
  }, [asking, busy, focusing]);

  // The window lets clicks through; it only takes them while the pointer is over the widget.
  // Changing place starts over, because the widget is no longer under the pointer.
  useEffect(() => {
    let over = false;
    let looking = false;
    window.api.setInteractive(false);
    setHover(false);
    const update = (now: boolean) => {
      if (drag.current || now === over) return;
      over = now;
      window.api.setInteractive(now);
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = window.setTimeout(() => {
        // Keep the card open while something is being typed in it.
        const typing = document.hasFocus() && document.activeElement instanceof HTMLInputElement;
        if (now || !typing) setHover(now);
        looking = now;
        if (now) seen();
      }, now ? OPEN_DELAY : CLOSE_DELAY);
    };
    const move = (e: MouseEvent) => {
      // The button was released outside of the window, where nobody could report it.
      if (e.buttons === 0 && !drag.current?.moving) drag.current = null;
      update(surface.current?.contains(e.target as Node) ?? false);
      if (looking) seen();
    };
    const leave = () => update(false);
    const blur = () => !over && setHover(false);
    document.addEventListener('keydown', seen);
    document.addEventListener('mousemove', move);
    document.documentElement.addEventListener('mouseleave', leave);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('keydown', seen);
      document.removeEventListener('mousemove', move);
      document.documentElement.removeEventListener('mouseleave', leave);
      window.removeEventListener('blur', blur);
      window.clearTimeout(hoverTimer.current);
    };
  }, [anchor.centered]);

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
    // The size it is heading to, in case it is still stretching.
    const { offsetWidth: width, offsetHeight: height } = surface.current.querySelector<HTMLElement>('.content:not(.leaving)')!;
    window.api.dragEnd({ width, height });
    // The release after a drag is not a click on the button below.
    const stop = (e: MouseEvent) => e.stopPropagation();
    window.addEventListener('click', stop, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }));
  }

  const open = hover || (asking && !busy) || s.centered || !s.settings.collapse;
  const large = s.notice === 2;
  let id: string;
  let content: ReactNode;
  if (!open) [id, content] = ['pill', <Pill onOpen={() => setHover(true)} />];
  else if (level > 0) [id, content] = [level === 2 ? 'alert-large' : 'alert', <AlertCard large={level === 2} />];
  else if (upMs !== null) [id, content] = ['standing', <StandingCard />];
  else if (s.timer.phase === 'focus') [id, content] = ['focus', <FocusCard />];
  else if (s.timer.phase === 'choosing') [id, content] = [large ? 'choosing-large' : 'choosing', <ChoosingCard large={large} />];
  else [id, content] = [large ? 'break-large' : 'break', <BreakCard large={large} />];

  return (
    <div className="stage" data-h={anchor.centered ? 'center' : anchor.h} data-v={anchor.centered ? 'center' : anchor.v}>
      <Island id={id} compact={!open} calling={level === 1 || s.notice === 1} amber={level > 0} shell={surface} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {content}
      </Island>
    </div>
  );
}
