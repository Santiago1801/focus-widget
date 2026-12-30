import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Snapshot } from '../application/snapshot';
import { translator, type Translate } from '../shared/i18n';

const Context = createContext<{ s: Snapshot; t: Translate } | null>(null);

export function useApp() {
  const value = useContext(Context);
  if (!value) throw new Error('useApp needs AppProvider');
  return value;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [s, setSnapshot] = useState<Snapshot | null>(null);
  useEffect(() => {
    void window.api.snapshot().then(setSnapshot);
    return window.api.onSnapshot(setSnapshot);
  }, []);
  const language = s?.settings.language ?? 'es';
  const t = useMemo(() => translator(language), [language]);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return s && <Context value={{ s, t }}>{children}</Context>;
}

export function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Time without an end can go on for hours. */
export function stopwatch(ms: number): string {
  const hours = Math.floor(ms / 3_600_000);
  return hours ? `${hours}:${clock(ms % 3_600_000).padStart(5, '0')}` : clock(ms);
}

/** Remaining time rounds up, so it reaches zero only at the end. */
export const countdown = (ms: number) => clock(Math.ceil(ms / 1000) * 1000);
export const minutes = (ms: number) => Math.floor(ms / 60_000);
