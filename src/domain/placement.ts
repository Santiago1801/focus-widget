/** Where the widget sits. The point is the widget's own corner named by the anchor. */
export interface Placement {
  x: number;
  y: number;
  h: 'left' | 'right';
  v: 'top' | 'bottom';
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Size {
  width: number;
  height: number;
}

/** The window is larger than the widget: it holds the expanded card and its shadow. */
export const STAGE: Size = { width: 460, height: 500 };
/** In the center there is room to be seen from afar. */
export const CENTER_STAGE: Size = { width: 680, height: 660 };
export const STAGE_PAD = 24;
const MARGIN = 16;
const SNAP = 56;

export function stageBounds(p: Placement): Rect {
  return {
    x: Math.round(p.h === 'left' ? p.x - STAGE_PAD : p.x + STAGE_PAD - STAGE.width),
    y: Math.round(p.v === 'top' ? p.y - STAGE_PAD : p.y + STAGE_PAD - STAGE.height),
    ...STAGE,
  };
}

/** The rectangle of the visible card inside a stage at the given place. */
export function cardRect(p: Placement, card: Size): Rect {
  return {
    x: p.h === 'left' ? p.x : p.x - card.width,
    y: p.v === 'top' ? p.y : p.y - card.height,
    ...card,
  };
}

/** Keeps the card on screen and picks the anchor, so that it always expands inwards. */
export function settle(card: Rect, area: Rect, snap: boolean): Placement {
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  const h = card.x + card.width / 2 < area.x + area.width / 2 ? 'left' : 'right';
  const v = card.y + card.height / 2 < area.y + area.height / 2 ? 'top' : 'bottom';
  const place = (near: number, edge: number, inwards: 1 | -1) => {
    const gap = (near - edge) * inwards;
    if (gap < 0) return edge + (snap ? MARGIN * inwards : 0);
    return snap && gap < SNAP ? edge + MARGIN * inwards : near;
  };
  return {
    h,
    v,
    x: h === 'left' ? place(card.x, area.x, 1) : place(card.x + card.width, right, -1),
    y: v === 'top' ? place(card.y, area.y, 1) : place(card.y + card.height, bottom, -1),
  };
}

export const centered = (area: Rect): Rect => ({
  x: Math.round(area.x + (area.width - CENTER_STAGE.width) / 2),
  y: Math.round(area.y + (area.height - CENTER_STAGE.height) / 2),
  ...CENTER_STAGE,
});
