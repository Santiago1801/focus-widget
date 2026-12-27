import type { Accessory } from '../../domain/goals';
import type { Companion } from '../../domain/settings';
import { useApp } from '../app-context';

export type Pose = 'sit' | 'stretch' | 'sleep';

const INK = '#1C2A2E';
const LOOK = {
  cat: { fur: '#F4F1EA', shade: '#BFC3C0', muzzle: null, tail: 8 },
  wolf: { fur: '#9FB2BE', shade: '#667C8A', muzzle: '#EEF2F3', tail: 14 },
  dog: { fur: '#BC7843', shade: '#6E4326', muzzle: '#F5E1C4', tail: 9 },
};

/** Drawn around (0, 0) at the size of the sitting pose. */
function Head({ kind, open, wears }: { kind: Companion; open: boolean; wears: readonly Accessory[] }) {
  const { fur, shade, muzzle } = LOOK[kind];
  return (
    <>
      {kind === 'cat' && <path d="M-22-3-21-29-4-17ZM22-3 21-29 4-17Z" fill={shade} />}
      {kind === 'wolf' && <path d="M-24 0-24-35-3-17ZM24 0 24-35 3-17ZM-23-4-32 12-14 17ZM23-4 32 12 14 17Z" fill={shade} />}
      <ellipse rx="25" ry="20" fill={fur} />
      {kind === 'dog' && (
        <path d="M-15-17C-32-18-36 8-27 17-18 14-18-2-15-17ZM15-17C32-18 36 8 27 17 18 14 18-2 15-17Z" fill={shade} />
      )}
      {muzzle ? (
        <>
          <ellipse cy="10" rx={kind === 'wolf' ? 8 : 10} ry="8" fill={muzzle} />
          <ellipse cy="6" rx="4" ry="3" fill={INK} />
        </>
      ) : (
        <path d="M-3.5 7H3.5L0 10.500Z" fill="#D9776C" />
      )}
      {open ? (
        <>
          <circle cx="-10" cy="-1" r="3.4" fill={INK} />
          <circle cx="10" cy="-1" r="3.4" fill={INK} />
        </>
      ) : (
        <path d="M-14-2Q-10 3-6-2M6-2Q10 3 14-2" fill="none" stroke={INK} strokeWidth="2.600" strokeLinecap="round" />
      )}
      {wears.includes('glasses') && (
        <g fill="none" stroke={INK} strokeWidth="2">
          <circle cx="-10" cy="-1" r="7.500" />
          <circle cx="10" cy="-1" r="7.500" />
          <path d="M-2.500-1H2.500" />
        </g>
      )}
      {wears.includes('hat') && (
        <>
          <path d="M-13-15C-13-33 13-33 13-15Z" fill="#E0665A" />
          <path d="M-14-15H14" stroke="#FFE3DE" strokeWidth="5" strokeLinecap="round" />
          <circle cy="-30" r="4" fill="#FFE3DE" />
        </>
      )}
    </>
  );
}

const Scarf = () => (
  <>
    <path d="M8 1 13 15" stroke="#3E7FC1" strokeWidth="8" strokeLinecap="round" />
    <path d="M-14 0Q0 6 14 0" fill="none" stroke="#5B9BDD" strokeWidth="8" strokeLinecap="round" />
  </>
);

export function Animal({ kind, pose, width, wears = [], decorative = false }: {
  kind: Companion;
  pose: Pose;
  width: number;
  wears?: readonly Accessory[];
  /** Nearby text already names it. */
  decorative?: boolean;
}) {
  const { t } = useApp();
  const { fur, shade, muzzle, tail } = LOOK[kind];
  const label = t(pose === 'sit' ? 'animalFocus' : pose === 'stretch' ? 'animalStretch' : 'animalSleep', { name: t(kind) });
  const a11y = decorative ? ({ 'aria-hidden': true } as const) : ({ role: 'img', 'aria-label': label } as const);
  const line = { fill: 'none', strokeLinecap: 'round' } as const;
  const scarf = wears.includes('scarf');

  if (pose === 'sit') {
    return (
      <svg viewBox="0 0 100 96" width={width} {...a11y}>
        <path d="M68 84C88 86 91 68 82 60" stroke={shade} strokeWidth={tail} {...line} />
        <path d="M29 92C27 62 38 52 50 52S73 62 71 92Z" fill={fur} />
        {muzzle && <ellipse cx="50" cy="68" rx="10" ry="13" fill={muzzle} />}
        <path d="M44 92V80M56 92V80" stroke={shade} strokeWidth="3" {...line} />
        {scarf && <g transform="translate(50 57)"><Scarf /></g>}
        <g transform="translate(50 37)"><Head kind={kind} open wears={wears} /></g>
      </svg>
    );
  }
  if (pose === 'stretch') {
    return (
      <svg viewBox="0 0 140 96" width={width} {...a11y}>
        <path d="M108 38C124 32 116 16 128 12" stroke={shade} strokeWidth={tail} {...line} />
        <path d="M112 46 116 86" stroke={shade} strokeWidth="12" {...line} />
        <path d="M44 74C66 74 78 46 102 42" stroke={fur} strokeWidth="26" {...line} />
        <path d="M100 48 102 86" stroke={fur} strokeWidth="12" {...line} />
        <path d="M48 80 12 86" stroke={fur} strokeWidth="11" {...line} />
        {scarf && <g transform="translate(40 73) scale(.76)"><Scarf /></g>}
        <g transform="translate(36 58) scale(.76)"><Head kind={kind} open={false} wears={wears} /></g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 80" width={width} {...a11y}>
      <ellipse cx="66" cy="48" rx="46" ry="26" fill={fur} />
      <path d="M104 56C98 72 68 73 54 70" stroke={shade} strokeWidth={tail} {...line} />
      {scarf && <g transform="translate(34 66) scale(.84)"><Scarf /></g>}
      <g transform="translate(30 50) scale(.84)"><Head kind={kind} open={false} wears={wears} /></g>
    </svg>
  );
}
