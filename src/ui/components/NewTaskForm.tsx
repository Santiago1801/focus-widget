import { useState, type FormEvent } from 'react';
import { TASK_MINUTES } from '../../domain/tasks';
import { useApp } from '../app-context';

export function NewTaskForm({ withGoal = false }: { withGoal?: boolean }) {
  const { s, t } = useApp();
  const [title, setTitle] = useState('');
  const [goalId, setGoalId] = useState('');
  const [length, setLength] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const r = await window.api.run({ type: 'addTask', title, goalId: goalId || null, minutes: length ? Number(length) : null });
    if (!r.ok) return;
    setTitle('');
    setLength('');
  }

  return (
    <form className={withGoal ? 'new-task with-goal' : 'new-task'} onSubmit={add}>
      <label className="field">
        <span>{t('newTask')}</span>
        <input type="text" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      {withGoal && (
        <label className="field">
          <span>{t('goal')}</span>
          <select value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">{t('noGoal')}</option>
            {s.goals.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
      )}
      {withGoal && (
        <label className="field">
          <span>{t('taskMinutes')}</span>
          <input type="number" min={TASK_MINUTES[0]} max={TASK_MINUTES[1]} placeholder={t('noLimit')} value={length} onChange={(e) => setLength(e.target.value)} />
        </label>
      )}
      <button type="submit" className="btn primary">{t('add')}</button>
      {withGoal && <p className="soft">{t('tracks')}</p>}
    </form>
  );
}
