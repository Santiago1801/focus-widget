/** Samples a damped spring as a CSS easing. Lower damping gives more bounce. */
function spring(damping: number, stiffness: number): string {
  const swing = stiffness * Math.sqrt(1 - damping ** 2);
  const points = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    if (i === 40) return 1;
    const decay = Math.exp(-damping * stiffness * t);
    return 1 - decay * (Math.cos(swing * t) + ((damping * stiffness) / swing) * Math.sin(swing * t));
  });
  return `linear(${points.map((p) => p.toFixed(4)).join(', ')})`;
}

export const OPEN = { easing: spring(0.72, 8), duration: 700 };
export const CLOSE = { easing: spring(0.92, 8), duration: 520 };
export const FADE_OUT_MS = 160;

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
