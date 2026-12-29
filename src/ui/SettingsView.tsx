import { useEffect, useState, type CSSProperties } from 'react';
import type { GoalView } from '../application/snapshot';
import { COMPANIONS, NUMBER_LIMITS, type Settings } from '../domain/settings';
import { minutes, useApp } from './app-context';
import { Animal } from './components/Animal';
import { Icon } from './components/Icon';
import { describeDays, GoalForm } from './GoalForm';

type NumberKey = keyof typeof NUMBER_LIMITS;
type ToggleKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

const set = (patch: Partial<Settings>) => void window.api.run({ type: 'setSettings', patch });

function NumberRow({ name, unit = 'min' }: { name: NumberKey; unit?: 'min' | 'rounds' }) {
  const { s, t } = useApp();
  const saved = s.settings[name];
  const [draft, setDraft] = useState(String(saved));
  const [min, max] = NUMBER_LIMITS[name];
  useEffect(() => setDraft(String(saved)), [saved]);
  const value = Number(draft);
  const valid = draft !== '' && Number.isInteger(value) && value >= min && value <= max;
  return (
    <label className="setting">
      <span>{t(name)}</span>
      <span className="amount">
        <input
          type="number" min={min} max={max} value={draft} aria-invalid={!valid}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => (valid ? set({ [name]: value }) : setDraft(String(saved)))}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span className="soft">{t(unit)}</span>
      </span>
    </label>
  );
}

function ToggleRow({ name }: { name: ToggleKey }) {
  const { s, t } = useApp();
  return (
    <label className="setting">
      <span>{t(name)}</span>
      <input type="checkbox" checked={s.settings[name]} onChange={(e) => set({ [name]: e.target.checked })} />
    </label>
  );
}

function GoalCard({ goal, onEdit }: { goal: GoalView; onEdit: () => void }) {
  const { s, t } = useApp();
  const letters = t('initials').split(',');
  return (
    <article className="goal">
      <div className="row">
        <div>
          <h3>{goal.name}</h3>
          <p className="soft">{t('minADay', { n: goal.minutes, when: describeDays(goal.days, t) })}</p>
        </div>
        <div className="actions">
          <span className="streak big"><Icon name="flame" size={22} />{t(goal.streak === 1 ? 'dayOne' : 'days', { n: goal.streak })}</span>
          <button type="button" className="btn small" aria-label={t('editNamed', { name: goal.name })} onClick={onEdit}>{t('edit')}</button>
        </div>
      </div>
      <div className="row">
        <div className="week">
          {goal.week.map((d, i) => {
            const partial = !d.met && d.percent > 0;
            return (
              <span
                key={i}
                className={d.met ? 'met' : [d.planned && 'planned', partial && 'partial'].filter(Boolean).join(' ')}
                style={partial ? { '--done': `${d.percent}%` } as CSSProperties : undefined}
                title={d.planned || d.percent > 0 ? `${d.percent}%` : undefined}
              >
                {letters[i]}
              </span>
            );
          })}
        </div>
        <span>{goal.plannedToday || goal.todayMs > 0 ? t('todayMin', { done: minutes(goal.todayMs), n: goal.minutes }) : t('dayOff')}</span>
      </div>
      {s.reward && <p className="soft">{t('reward', { n: s.reward.days, item: t(s.reward.id) })}</p>}
    </article>
  );
}

export function SettingsView() {
  const { s, t } = useApp();
  const [editing, setEditing] = useState<GoalView | 'new' | null>(null);
  return (
    <div className="page">
      <main>
        <div className="row">
          <h1>{t('goals')}</h1>
          <button type="button" className="btn primary" onClick={() => setEditing('new')}><Icon name="plus" />{t('newGoal')}</button>
        </div>
        {s.goals.length === 0 && <p className="empty">{t('noGoals')}</p>}
        {s.goals.map((g) => <GoalCard key={g.id} goal={g} onEdit={() => setEditing(g)} />)}
        <div className="growth">
          <Animal kind={s.settings.companion} pose="sit" width={96} wears={s.accessories} />
          <p>{t('growth')}{!s.reward && ` ${t('allRewards')}`}</p>
        </div>
      </main>
      <aside>
        <section>
          <h2>{t('companion')}</h2>
          <div className="companions">
            {COMPANIONS.map((kind) => (
              <label key={kind}>
                <Animal kind={kind} pose="sit" width={68} decorative />
                <span><input type="radio" name="companion" checked={s.settings.companion === kind} onChange={() => set({ companion: kind })} />{t(kind)}</span>
              </label>
            ))}
          </div>
        </section>
        <section>
          <h2>{t('timer')}</h2>
          <NumberRow name="focusMin" />
          <NumberRow name="shortBreakMin" />
          <NumberRow name="longBreakMin" />
          <NumberRow name="longBreakEvery" unit="rounds" />
          <ToggleRow name="autoBreak" />
          <ToggleRow name="carryOver" />
        </section>
        <section>
          <h2>{t('backCare')}</h2>
          <NumberRow name="standEveryMin" />
          <NumberRow name="stayUpMin" />
        </section>
        <section>
          <h2>{t('widget')}</h2>
          <ToggleRow name="collapse" />
          <ToggleRow name="alwaysOnTop" />
          <ToggleRow name="snap" />
          <ToggleRow name="sound" />
          <ToggleRow name="startWithSystem" />
          <label className="setting">
            <span>{t('language')}</span>
            <select value={s.settings.language} onChange={(e) => set({ language: e.target.value as Settings['language'] })}>
              <option value="es">Español</option>
              <option value="en">English</option>
            </select>
          </label>
        </section>
      </aside>
      {editing && <GoalForm key={editing === 'new' ? 'new' : editing.id} goal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
