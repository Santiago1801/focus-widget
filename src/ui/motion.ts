/** Position of a damped spring from 0 to 1. Lower damping gives more bounce. */
function springAt(damping: number, stiffness: number, t: number): number {
  if (t >= 1) return 1;
  const swing = stiffness * Math.sqrt(1 - damping ** 2);
  const decay = Math.exp(-damping * stiffness * t);
  return 1 - decay * (Math.cos(swing * t) + ((damping * stiffness) / swing) * Math.sin(swing * t));
}

/** The same spring as a CSS easing. */
function spring(damping: number, stiffness: number): string {
  const points = Array.from({ length: 41 }, (_, i) => springAt(damping, stiffness, i / 40));
  return `linear(${points.map((p) => p.toFixed(4)).join(', ')})`;
}

export const OPEN = { easing: spring(0.72, 8), duration: 700 };
export const CLOSE = { easing: spring(0.92, 8), duration: 520 };
/** Crossing the screen takes as long as opening, without the bounce. */
export const GLIDE_MS = OPEN.duration;
export const LONGEST_FRAME_MS = 32;
export const glideAt = (t: number) => springAt(0.92, 8, t);
export const FADE_OUT_MS = 160;

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
