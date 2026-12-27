/** Local calendar day, as YYYY-MM-DD. String order is calendar order. */
export type DayKey = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function dayOf(ms: number): DayKey {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parts(day: DayKey): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return [y, m - 1, d];
}

export function startOfDay(day: DayKey): number {
  const [y, m, d] = parts(day);
  return new Date(y, m, d).getTime();
}

export function addDays(day: DayKey, n: number): DayKey {
  const [y, m, d] = parts(day);
  // Noon avoids landing on a day that skips midnight.
  return dayOf(new Date(y, m, d + n, 12).getTime());
}

/** 0 is Monday, 6 is Sunday. */
export function weekday(day: DayKey): number {
  const [y, m, d] = parts(day);
  return (new Date(y, m, d, 12).getDay() + 6) % 7;
}

/** Splits a span of time at local midnights. */
export function splitByDay(from: number, to: number): { day: DayKey; ms: number }[] {
  const out: { day: DayKey; ms: number }[] = [];
  let cursor = from;
  while (cursor < to) {
    const day = dayOf(cursor);
    const end = Math.min(to, startOfDay(addDays(day, 1)));
    out.push({ day, ms: end - cursor });
    cursor = end;
  }
  return out;
}
