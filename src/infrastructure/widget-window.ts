import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from 'electron';
import { between, cardRect, centered, settle, stageBounds, type Placement, type Rect, type Size } from '../domain/placement';
import type { Anchor } from '../shared/api';

const PILL: Size = { width: 204, height: 64 };

/**
 * The window has a fixed size and is mostly transparent. The widget is drawn in the corner
 * nearest to the edge of the screen, and clicks outside of it reach whatever is behind.
 */
export class WidgetWindow {
  readonly win: BrowserWindow;
  private place: Placement;
  private isCentered = false;
  /** The card shown in the center, and the screen it is shown on. */
  private center: { card: Size; area: Rect } | null = null;
  private glide: { from: Rect; to: Rect } | null = null;
  private drag: { cursor: Electron.Point; place: Placement } | null = null;

  constructor(
    options: BrowserWindowConstructorOptions,
    saved: Placement | null,
    private readonly rules: { snap: () => boolean; onTop: () => boolean; save: (p: Placement) => void },
  ) {
    this.place = saved ? this.resettle(saved) : this.defaultPlace();
    this.win = new BrowserWindow({
      ...options,
      ...stageBounds(this.place),
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
    });
    this.setInteractive(false);
    this.applyLevel();
    if (process.platform === 'darwin') this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // Showing it must never take the keyboard away from the app in use.
    this.win.once('ready-to-show', () => this.win.showInactive());
    const refit = () => this.moveTo(this.resettle(this.place));
    screen.on('display-removed', refit);
    screen.on('display-metrics-changed', refit);
  }

  get anchor(): Anchor {
    return { h: this.place.h, v: this.place.v };
  }

  setInteractive(on: boolean): void {
    this.win.setIgnoreMouseEvents(!on, { forward: true });
  }

  applyLevel(): void {
    // A centered notice must be seen even when the widget is not always on top.
    if (this.isCentered) this.win.setAlwaysOnTop(true, 'screen-saver');
    else this.win.setAlwaysOnTop(this.rules.onTop(), 'floating');
  }

  setCentered(on: boolean): void {
    if (on === this.isCentered) return;
    this.isCentered = on;
    this.drag = null;
    this.applyLevel();
    if (on) this.win.showInactive();
  }

  /** The widget draws each step, so that the window moves in time with the card it holds. */
  glideTo(card: Size | null): void {
    if ((card !== null) !== this.isCentered) return;
    // The center is that of the screen in use, which may not be the one with the widget.
    const area = this.center?.area ?? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    this.center = card && { card, area };
    this.glide = { from: this.win.getBounds(), to: this.target() };
  }

  glideStep(part: number): void {
    if (!this.glide) return;
    const { from, to } = this.glide;
    if (part >= 1) this.glide = null;
    this.win.setBounds(part >= 1 ? to : between(from, to, part));
  }

  private target(): Rect {
    return stageBounds(this.center ? centered(this.place, this.center.card, this.center.area) : this.place);
  }

  reset(): void {
    this.moveTo(this.defaultPlace());
    this.win.showInactive();
  }

  dragStart(): void {
    if (!this.isCentered && !this.glide) this.drag = { cursor: screen.getCursorScreenPoint(), place: this.place };
  }

  dragMove(): void {
    if (!this.drag) return;
    this.win.setBounds(stageBounds(this.dragged(this.drag)));
  }

  dragEnd(card: Size): void {
    if (!this.drag) return;
    const dropped = this.dragged(this.drag);
    this.drag = null;
    const rect = cardRect(dropped, card);
    this.moveTo(settle(rect, this.areaAt(rect), this.rules.snap()));
  }

  private dragged({ cursor, place }: NonNullable<typeof this.drag>): Placement {
    const at = screen.getCursorScreenPoint();
    return { ...place, x: place.x + at.x - cursor.x, y: place.y + at.y - cursor.y };
  }

  private moveTo(place: Placement): void {
    this.place = place;
    this.rules.save(place);
    this.refresh();
  }

  private refresh(): void {
    if (this.win.isDestroyed()) return;
    this.glide = null;
    if (this.center) this.center.area = screen.getDisplayNearestPoint(this.center.area).workArea;
    this.win.setBounds(this.target());
    this.win.webContents.send('anchor', this.anchor);
  }

  private resettle(place: Placement): Placement {
    const rect = cardRect(place, PILL);
    return settle(rect, this.areaAt(rect), false);
  }

  private areaAt(rect: Electron.Rectangle): Electron.Rectangle {
    const round = { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
    return screen.getDisplayMatching(round).workArea;
  }

  private defaultPlace(): Placement {
    const { x, y, width } = screen.getPrimaryDisplay().workArea;
    return settle({ x: x + width - PILL.width, y, ...PILL }, screen.getPrimaryDisplay().workArea, true);
  }
}

