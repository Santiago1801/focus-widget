export const COMPANIONS = ['cat', 'wolf', 'dog'] as const;
export type Companion = (typeof COMPANIONS)[number];
export type Language = 'es' | 'en';

export interface Settings {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  longBreakEvery: number;
  autoBreak: boolean;
  carryOver: boolean;
  standEveryMin: number;
  stayUpMin: number;
  alertGrowsMin: number;
  alertCentersMin: number;
  collapse: boolean;
  alwaysOnTop: boolean;
  snap: boolean;
  sound: boolean;
  startWithSystem: boolean;
  companion: Companion;
  language: Language;
}

export const DEFAULT_SETTINGS: Settings = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longBreakEvery: 4,
  autoBreak: true,
  carryOver: true,
  standEveryMin: 45,
  stayUpMin: 3,
  alertGrowsMin: 1,
  alertCentersMin: 3,
  collapse: true,
  alwaysOnTop: true,
  snap: true,
  sound: true,
  startWithSystem: false,
  companion: 'cat',
  language: 'es',
};

export const NUMBER_LIMITS = {
  focusMin: [1, 180],
  shortBreakMin: [1, 60],
  longBreakMin: [1, 120],
  longBreakEvery: [2, 12],
  standEveryMin: [5, 240],
  stayUpMin: [1, 30],
  alertGrowsMin: [1, 30],
  alertCentersMin: [1, 60],
} as const satisfies Partial<Record<keyof Settings, readonly [number, number]>>;

/** Applies only known, valid values. Anything else keeps its current value. */
export function mergeSettings(current: Settings, patch: unknown): Settings {
  const next = { ...current } as Record<string, unknown>;
  if (typeof patch !== 'object' || patch === null) return current;
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(DEFAULT_SETTINGS, key)) continue;
    if (key in NUMBER_LIMITS) {
      const [min, max] = NUMBER_LIMITS[key as keyof typeof NUMBER_LIMITS];
      if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) next[key] = value;
    } else if (key === 'companion') {
      if (COMPANIONS.includes(value as Companion)) next[key] = value;
    } else if (key === 'language') {
      if (value === 'es' || value === 'en') next[key] = value;
    } else if (typeof value === 'boolean') {
      next[key] = value;
    }
  }
  const merged = next as unknown as Settings;
  // The center step always comes after the growing step.
  if (merged.alertCentersMin <= merged.alertGrowsMin) merged.alertCentersMin = merged.alertGrowsMin + 1;
  return merged;
}
