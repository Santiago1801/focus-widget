import { useState, type FormEvent } from 'react';
import { useApp } from '../app-context';

export function NewTaskForm({ withGoal = false }: { withGoal?: boolean }) {
  const { s, t } = useApp();
  const [title, setTitle] = useState('');
  const [goalId, setGoalId] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const r = await window.api.run({ type: 'addTask', title, goalId: goalId || null });
    if (r.ok) setTitle('');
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
      <button type="submit" className="btn primary">{t('add')}</button>
    </form>
  );
}
