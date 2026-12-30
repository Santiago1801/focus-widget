export interface Posture {
  sittingSince: number | null;
  snoozedUntil: number | null;
  /** Set while the person is standing. */
  upUntil: number | null;
  /** Standing, but still at the computer, so focus goes on. */
  working: boolean;
  /** When the alert for this sitting period was first shown. */
  alertedAt: number | null;
}

export interface PostureRules {
  standEveryMin: number;
  stayUpMin: number;
}

export const AWAY_MS = 5 * 60_000;
export const SNOOZE_MS = 5 * 60_000;
const MIN = 60_000;

export const sitDown = (now: number): Posture => ({
  sittingSince: now,
  snoozedUntil: null,
  upUntil: null,
  working: false,
  alertedAt: null,
});

/** Being away counts as standing, so sitting time restarts on return. */
export const leave = (): Posture => ({ sittingSince: null, snoozedUntil: null, upUntil: null, working: false, alertedAt: null });

export const standUp = (now: number, rules: PostureRules): Posture => ({
  ...leave(),
  upUntil: now + rules.stayUpMin * MIN,
});

/** Someone who is already up does not have to stand for longer. */
export const workStanding = (p: Posture, now: number, rules: PostureRules): Posture => ({
  ...(p.upUntil === null ? standUp(now, rules) : p),
  working: true,
});

export const snooze = (p: Posture, now: number): Posture => ({ ...p, snoozedUntil: now + SNOOZE_MS, alertedAt: null });

export interface BreakSpan {
  start: number;
  end: number;
}

function dueAt(p: Posture, rules: PostureRules, rest: BreakSpan | null): number | null {
  if (p.sittingSince === null) return null;
  if (p.snoozedUntil !== null) return p.snoozedUntil;
  const due = p.sittingSince + rules.standEveryMin * MIN;
  // An alert that would fall inside a break joins its start, so there is only one interruption.
  return rest && due > rest.start && due <= rest.end ? rest.start : due;
}

export function advance(
  p: Posture,
  now: number,
  idleMs: number,
  rules: PostureRules,
  rest: BreakSpan | null,
): { posture: Posture; event: 'alert' | 'satDown' | null } {
  if (p.upUntil !== null) {
    return now >= p.upUntil ? { posture: sitDown(now), event: 'satDown' } : { posture: p, event: null };
  }
  if (idleMs >= AWAY_MS) return { posture: p.sittingSince === null ? p : leave(), event: null };
  if (p.sittingSince === null) return { posture: sitDown(now), event: null };
  if (now < p.sittingSince) return { posture: sitDown(now), event: null };
  const due = dueAt(p, rules, rest);
  if (p.alertedAt === null && due !== null && now >= due) return { posture: { ...p, alertedAt: now }, event: 'alert' };
  return { posture: p, event: null };
}

/** Shown until the person stands up, postpones it or goes away. */
export const isAlerting = (p: Posture) => p.alertedAt !== null;

/** Time asleep counts as time away once it is long enough; alerts never pile up. */
export function wake(p: Posture, now: number, sleptMs: number): Posture {
  if (p.sittingSince === null && p.upUntil === null) return p;
  if (sleptMs >= AWAY_MS) return sitDown(now);
  const shift = (t: number | null) => (t === null ? null : t + sleptMs);
  return {
    ...p,
    sittingSince: shift(p.sittingSince),
    snoozedUntil: shift(p.snoozedUntil),
    upUntil: shift(p.upUntil),
    alertedAt: shift(p.alertedAt),
  };
}
