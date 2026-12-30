import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, powerMonitor, Tray, type BrowserWindowConstructorOptions } from 'electron';
import { parseCommand } from '../application/commands';
import { Engine, type AppEvent } from '../application/engine';
import type { Snapshot } from '../application/snapshot';
import type { Size } from '../domain/placement';
import type { View } from '../shared/api';
import { translator } from '../shared/i18n';
import { SqliteStore } from './sqlite-store';
import { WidgetWindow } from './widget-window';

// Tests and development can use their own data folder.
if (!app.isPackaged && process.env.FOCUS_WIDGET_DATA) app.setPath('userData', process.env.FOCUS_WIDGET_DATA);

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);

const secure: BrowserWindowConstructorOptions = {
  webPreferences: {
    preload: join(import.meta.dirname, '../preload/index.cjs'),
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    autoplayPolicy: 'no-user-gesture-required',
  },
};

function load(win: BrowserWindow, view: View): void {
  // The windows only ever show the app itself.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  const dev = process.env.ELECTRON_RENDERER_URL;
  if (dev && !app.isPackaged) void win.loadURL(`${dev}?view=${view}`);
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'), { query: { view } });
}

function isSize(v: unknown): v is Size {
  const { width, height } = (v ?? {}) as Record<string, unknown>;
  return typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0;
}

function start(): void {
  app.setAppUserModelId('app.focuswidget');
  if (process.platform === 'darwin') app.dock?.hide();
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);

  let store: SqliteStore;
  try {
    store = new SqliteStore(join(app.getPath('userData'), 'data.db'));
  } catch (error) {
    dialog.showErrorBox(translator('es')('openFailed'), String(error));
    app.exit(1);
    return;
  }

  const engine = new Engine(
    { store, now: () => Date.now(), idleMs: () => powerMonitor.getSystemIdleTime() * 1000, newId: randomUUID },
    (event: AppEvent) => {
      if (!widget.win.isDestroyed()) widget.win.webContents.send('event', event);
    },
  );
  let last: Snapshot = engine.snapshot();
  const t = () => translator(last.settings.language);

  const widget = new WidgetWindow(secure, store.doc('placement'), {
    snap: () => last.settings.snap,
    onTop: () => last.settings.alwaysOnTop,
    save: (place) => guard(() => store.saveDoc('placement', place)),
  });
  load(widget.win, 'widget');

  const panels = new Map<View, BrowserWindow>();
  function open(view: 'tasks' | 'settings'): void {
    const existing = panels.get(view);
    if (existing) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      return;
    }
    const icon = join(app.getAppPath(), 'resources/icon.png');
    const win = new BrowserWindow(
      view === 'tasks'
        ? { ...secure, icon, width: 560, height: 680, frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: true, show: false, title: t()('tasks') }
        : { ...secure, icon, width: 1180, height: 860, minWidth: 420, minHeight: 480, backgroundColor: '#11343b', show: false, title: t()('settings') },
    );
    panels.set(view, win);
    win.on('page-title-updated', (e) => e.preventDefault());
    win.once('ready-to-show', () => win.show());
    win.on('closed', () => panels.delete(view));
    load(win, view);
  }

  const tray = new Tray(nativeImage.createFromPath(join(app.getAppPath(), 'resources/tray.png')));
  tray.setToolTip('Focus Widget');
  function buildMenu(): void {
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: t()('resetPlace'), click: () => widget.reset() },
        { label: t()('tasks'), click: () => open('tasks') },
        { label: t()('settings'), click: () => open('settings') },
        { type: 'separator' },
        { label: t()('quit'), click: () => app.quit() },
      ]),
    );
  }
  tray.on('double-click', () => open('settings'));

  function applySettings(before: Snapshot['settings'] | null): void {
    const now = last.settings;
    if (before?.language !== now.language) {
      buildMenu();
      panels.get('tasks')?.setTitle(t()('tasks'));
      panels.get('settings')?.setTitle(t()('settings'));
    }
    if (before?.alwaysOnTop !== now.alwaysOnTop) widget.applyLevel();
    if (app.isPackaged && before?.startWithSystem !== now.startWithSystem) app.setLoginItemSettings({ openAtLogin: now.startWithSystem });
  }

  function publish(): void {
    const before = last.settings;
    last = engine.snapshot();
    if (widget.win.isDestroyed()) return;
    if (before !== last.settings) applySettings(before);
    widget.setCentered(last.centered);
    for (const win of [widget.win, ...panels.values()]) win.webContents.send('snapshot', last);
  }

  let warned = false;
  /** Running time is kept in memory and written on the next attempt, so one failure is not fatal. */
  function guard(work: () => void): void {
    try {
      work();
      warned = false;
    } catch (error) {
      console.error(error);
      if (warned) return;
      warned = true;
      void dialog.showMessageBox({ type: 'warning', message: t()('saveFailed'), detail: String(error) });
    }
  }

  // Only the app's own windows may talk to the main process.
  const known = (e: { sender: Electron.WebContents }) =>
    (!widget.win.isDestroyed() && e.sender === widget.win.webContents) || [...panels.values()].some((w) => w.webContents === e.sender);
  const on = (channel: string, work: (e: Electron.IpcMainEvent, arg: unknown) => void) =>
    ipcMain.on(channel, (e, arg) => known(e) && work(e, arg));

  ipcMain.handle('snapshot', (e) => (known(e) ? engine.snapshot() : null));
  ipcMain.handle('anchor', (e) => (known(e) ? widget.anchor : null));
  ipcMain.handle('run', (e, raw) => {
    const command = known(e) ? parseCommand(raw) : null;
    if (!command) return { ok: false };
    let result: ReturnType<Engine['run']> = { ok: false };
    guard(() => (result = engine.run(command)));
    publish();
    return result;
  });
  on('open', (_, view) => (view === 'tasks' || view === 'settings') && open(view));
  on('close', (e) => [...panels.values()].find((w) => w.webContents === e.sender)?.close());
  on('interactive', (_, value) => widget.setInteractive(value === true));
  on('drag-start', () => widget.dragStart());
  on('drag-move', () => widget.dragMove());
  on('drag-end', (_, card) => isSize(card) && widget.dragEnd(card));
  on('glide-to', (_, card) => (card === null || isSize(card)) && widget.glideTo(card));
  on('glide-step', (_, part) => typeof part === 'number' && Number.isFinite(part) && widget.glideStep(part));

  const step = (work: () => void) => () => {
    guard(work);
    publish();
  };
  powerMonitor.on('suspend', step(() => engine.suspend()));
  powerMonitor.on('resume', step(() => engine.wake()));
  const timer = setInterval(step(() => engine.tick()), 1000);

  app.on('second-instance', () => {
    widget.win.showInactive();
    open('settings');
  });
  app.on('activate', () => open('settings'));
  app.on('window-all-closed', () => app.quit());

  let closed = false;
  function finish(): void {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    guard(() => {
      engine.tick();
      engine.save();
    });
    store.close();
  }
  widget.win.on('session-end', finish);
  // The widget is the app: without it nothing else makes sense.
  widget.win.on('closed', () => app.quit());
  app.on('will-quit', finish);

  applySettings(null);
  // With nothing to do yet, start where goals are created.
  if (last.goals.length === 0 && last.tasks.length === 0) open('settings');
}
