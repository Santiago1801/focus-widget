/** How insistent a notice is: none, in its corner, large in the center of the screen. */
export type AttentionLevel = 0 | 1 | 2;

export interface AttentionRules {
  insistSec: number;
}

/** A notice nobody responds to moves to the center, where it cannot be missed. */
export function attentionLevel(since: number | null, now: number, rules: AttentionRules): AttentionLevel {
  if (since === null) return 0;
  return now - since >= rules.insistSec * 1000 ? 2 : 1;
}
