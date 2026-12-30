import { useEffect } from 'react';
import { minutes, useApp } from './app-context';
import { Icon } from './components/Icon';
import { NewTaskForm } from './components/NewTaskForm';

export function TasksView() {
  const { s, t } = useApp();
  const done = s.tasks.filter((x) => x.done).length;
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && window.api.close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  return (
    <main className="sheet">
      <header className="sheet-head">
        <div>
          <h1>{t('tasks')}</h1>
          <p className="soft">{t('doneToday', { done, total: s.tasks.length })}</p>
        </div>
        <button type="button" className="round" aria-label={t('close')} onClick={() => window.api.close()}>
          <Icon name="close" />
        </button>
      </header>
      <div className="bar mint"><div style={{ width: `${s.tasks.length ? (done / s.tasks.length) * 100 : 0}%` }} /></div>
      {s.tasks.length === 0 ? (
        <p className="empty">{t('noTasks')}</p>
      ) : (
        <ul className="task-list">
          {s.tasks.map((task) => {
            const current = s.timer.phase === 'focus' && s.timer.taskId === task.id;
            return (
              <li key={task.id} className={task.done ? 'done' : ''}>
                <label>
                  <input type="checkbox" checked={task.done} onChange={() => void window.api.run({ type: 'toggleTask', id: task.id })} />
                  <span className="task-text">
                    <b>{task.title}</b>
                    <span className="soft">{[task.goalName ?? t('noGoal'), task.minutes !== null && t('minutes', { n: task.minutes }), task.spentMs >= 60_000 && t('spent', { n: minutes(task.spentMs) }), task.carried && t('carried')].filter(Boolean).join(', ')}</span>
                  </span>
                </label>
                {current && <span className="tag">{t('inFocus')}</span>}
                {!task.done && !current && (
                  <button type="button" className="btn small" aria-label={t('startTask', { name: task.title })} onClick={() => void window.api.run({ type: 'startTask', id: task.id })}>
                    {t('start')}
                  </button>
                )}
                <button type="button" className="round plain" aria-label={t('deleteTask', { name: task.title })} onClick={() => void window.api.run({ type: 'deleteTask', id: task.id })}>
                  <Icon name="trash" size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <NewTaskForm withGoal />
    </main>
  );
}
