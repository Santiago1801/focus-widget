import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { GoalView } from '../application/snapshot';
import type { GoalErrors, Weekdays } from '../domain/goals';
import type { Translate } from '../shared/i18n';
import { useApp } from './app-context';
import { Icon } from './components/Icon';

const FOCUS_OPTIONS = [15, 25, 45, 50];

export function describeDays(days: Weekdays, t: Translate): string {
  const key = days.map(Number).join('');
  if (key === '1111111') return t('everyDay');
  if (key === '1111100') return t('monFri');
  return t('weekdays').split(',').filter((_, i) => days[i]).map((d) => d.slice(0, 3)).join(', ');
}

export function GoalForm({ goal, onClose }: { goal: GoalView | null; onClose: () => void }) {
  const { s, t } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(goal?.name ?? '');
  const [minutes, setMinutes] = useState(String(goal?.minutes ?? 30));
  const [focus, setFocus] = useState(goal?.focusMin ? String(goal.focusMin) : '');
  const [days, setDays] = useState<Weekdays>(goal?.days ?? Array(7).fill(true));
  const [errors, setErrors] = useState<GoalErrors>({});
  const [sure, setSure] = useState(false);

  useEffect(() => dialog.current?.showModal(), []);

  const clear = (field: keyof GoalErrors) => setErrors(({ [field]: _, ...rest }) => rest);
  const amount = Number(minutes);
  const session = Number(focus) || s.settings.focusMin;
  const sessions = Math.ceil(amount / session);
  const when = describeDays(days, t);
  const plan =
    amount >= 5 && days.some(Boolean)
      ? t(sessions === 1 ? 'planOne' : 'planMany', { n: amount, when, s: sessions, m: session })
      : t('planEmpty');

  async function save(e: FormEvent) {
    e.preventDefault();
    const input = { name, minutes: amount, focusMin: focus ? Number(focus) : null, days };
    const r = await window.api.run(goal ? { type: 'editGoal', id: goal.id, goal: input } : { type: 'addGoal', goal: input });
    if (r.ok) onClose();
    else setErrors(r.errors ?? {});
  }
  async function remove() {
    if (!goal) return;
    if (!sure) return setSure(true);
    await window.api.run({ type: 'deleteGoal', id: goal.id });
    onClose();
  }

  return (
    <dialog ref={dialog} className="goal-dialog" aria-labelledby="goal-title" onClose={onClose}>
      <form onSubmit={save} noValidate>
        <header className="sheet-head">
          <h2 id="goal-title">{t(goal ? 'editGoal' : 'newGoal')}</h2>
          <button type="button" className="round" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
        </header>
        <label className="field">
          <span>{t('goalName')}</span>
          <input type="text" maxLength={60} autoFocus value={name} onChange={(e) => (setName(e.target.value), clear('name'))} aria-invalid={errors.name} />
          {errors.name && <span className="error" role="alert">{t('errName')}</span>}
        </label>
        <div className="pair">
          <label className="field">
            <span>{t('goalMinutes')}</span>
            <input type="number" min={5} max={720} step={5} value={minutes} onChange={(e) => (setMinutes(e.target.value), clear('minutes'))} aria-invalid={errors.minutes} />
            {errors.minutes && <span className="error" role="alert">{t('errMinutes')}</span>}
          </label>
          <label className="field">
            <span>{t('goalFocus')}</span>
            <select value={focus} onChange={(e) => setFocus(e.target.value)}>
              <option value="">{t('globalFocus', { n: s.settings.focusMin })}</option>
              {FOCUS_OPTIONS.map((n) => <option key={n} value={n}>{t('minutes', { n })}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="field">
          <legend>{t('whichDays')}</legend>
          <div className="day-picker">
            {t('initials').split(',').map((letter, i) => (
              <button key={i} type="button" aria-label={t('weekdays').split(',')[i]} aria-pressed={days[i]} onClick={() => (setDays(days.map((d, j) => (j === i ? !d : d))), clear('days'))}>
                {letter}
              </button>
            ))}
          </div>
          <span className="soft">{t('daysOff')}</span>
          {errors.days && <span className="error" role="alert">{t('errDays')}</span>}
        </fieldset>
        <p className="plan">{plan}</p>
        <footer className="actions">
          {goal && <button type="button" className="danger" onClick={() => void remove()}>{t(sure ? 'deleteSure' : 'deleteGoal')}</button>}
          <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn primary">{t(goal ? 'save' : 'addGoal')}</button>
        </footer>
      </form>
    </dialog>
  );
}
