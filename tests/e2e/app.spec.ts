import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';

let dir: string;
let app: ElectronApplication;
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.png`) })));

async function launch() {
  app = await _electron.launch({ args: ['.'], env: { ...process.env, FOCUS_WIDGET_DATA: dir } as Record<string, string> });
  // The machine running the tests may be idle, which would count as having stood up.
  await app.evaluate(({ powerMonitor }) => void (powerMonitor.getSystemIdleTime = () => 0));
  // The real mouse may cross the widget during a run; only simulated input should reach it.
  await view('widget');
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=widget'))!;
    win.setIgnoreMouseEvents(true);
    win.setIgnoreMouseEvents = () => {};
  });
}
async function view(name: string): Promise<Page> {
  const find = () => app.windows().find((w) => w.url().includes(`view=${name}`));
  await expect.poll(() => !!find()).toBe(true);
  const page = find()!;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#root > *').waitFor();
  return page;
}
/** Moves the app's clock ahead in steps too short to look like a sleep. */
async function advance(seconds: number) {
  await app.evaluate(async (_, total) => {
    const g = globalThis as unknown as { shift?: number; real?: () => number };
    if (!g.real) {
      g.real = Date.now.bind(Date);
      g.shift = 0;
      Date.now = () => g.real!() + g.shift!;
    }
    for (let left = total; left > 0; left -= 50) {
      g.shift! += Math.min(50, left) * 1000;
      await new Promise((r) => setTimeout(r, 1050));
    }
  }, seconds);
}
const emit = (event: 'suspend' | 'resume') => app.evaluate(({ powerMonitor }, e) => void powerMonitor.emit(e), event);

async function setNumber(page: Page, label: string, value: string) {
  await page.getByLabel(label).fill(value);
  await page.getByLabel(label).blur();
}

test.beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'focus-e2e-'));
  await launch();
});
test.afterEach(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('goal, task, focus, automatic break and next task', async () => {
  const settings = await view('settings');
  await settings.getByRole('button', { name: 'Nueva meta' }).click();
  await settings.getByRole('button', { name: 'Crear meta' }).click();
  await expect(settings.getByText('Escribe un nombre')).toBeVisible();
  await settings.getByLabel('¿Qué quieres mantener?').fill('Inglés');
  await expect(settings.getByText('Escribe un nombre')).toBeHidden();
  await settings.getByLabel('Minutos al día').fill('5');
  await shot(settings, 'goal-form');
  await settings.getByRole('button', { name: 'Crear meta' }).click();
  await expect(settings.getByRole('heading', { name: 'Inglés' })).toBeVisible();
  await setNumber(settings, 'Foco', '5');
  await setNumber(settings, 'Descanso corto', '1');

  const widget = await view('widget');
  const surface = widget.locator('.island');
  await expect(widget.locator('.pill')).toContainText('¿Qué sigue?');
  await surface.hover();
  await widget.locator('.tasks-row').click();
  const tasks = await view('tasks');
  await tasks.getByLabel('Nueva tarea').fill('Apuntes de la unidad 4');
  await tasks.getByLabel('Meta').selectOption({ label: 'Inglés' });
  await tasks.getByRole('button', { name: 'Agregar' }).click();
  await tasks.getByLabel('Nueva tarea').fill('Pagar internet');
  await tasks.getByLabel('Meta').selectOption('');
  await tasks.getByRole('button', { name: 'Agregar' }).click();
  await expect(tasks.getByText('0 de 2 hechas hoy')).toBeVisible();
  await tasks.getByLabel('Pagar internet').first().click();
  await expect(tasks.getByText('1 de 2 hechas hoy')).toBeVisible();
  await shot(tasks, 'tasks');

  await widget.mouse.move(2, 490);
  await expect(widget.locator('.pill')).toBeVisible();
  await shot(widget, 'pill-choosing');
  await surface.hover();
  await expect(widget.getByText('¿Qué vas a hacer ahora?')).toBeVisible();
  await shot(widget, 'choosing');
  await widget.locator('.choice').click();
  await expect(widget.getByText('1 de 2 hechas')).toBeVisible();
  await shot(widget, 'focus');
  await widget.mouse.move(2, 490);
  await shot(widget, 'pill-focus');

  await advance(300);
  await expect(widget.locator('.pill')).toContainText('Descanso corto');
  await expect(settings.getByText('5 de 5 min hoy')).toBeVisible();
  await expect(settings.getByText('1 día', { exact: true })).toBeVisible();
  await shot(settings, 'settings');
  await advance(60);
  await expect(widget.getByText('¿Qué vas a hacer ahora?')).toBeVisible();
});

test('sleep pauses focus, and everything is there after a restart', async () => {
  const widget = await view('widget');
  await widget.locator('.island').hover();
  await widget.getByLabel('Nueva tarea').fill('Leer capítulo 4');
  await widget.getByRole('button', { name: 'Agregar' }).click();
  await widget.locator('.choice').click();
  await advance(100);
  await emit('suspend');
  await emit('resume');
  await expect(widget.getByText('el equipo se suspendió')).toBeVisible();
  await shot(widget, 'slept');
  await widget.getByRole('button', { name: 'Continuar' }).click();
  await expect(widget.getByRole('button', { name: 'Pausar' })).toBeVisible();

  await app.close();
  await launch();
  const again = await view('widget');
  await again.locator('.island').hover();
  await expect(again.getByText('Leer capítulo 4')).toBeVisible();
  await expect(again.getByText('la app se cerró')).toBeVisible();
  await expect(again.locator('.time strong')).toHaveText(/^1:4\d$/);
});

test('stand-up alert changes color and goes to the center', async () => {
  const settings = await view('settings');
  await setNumber(settings, 'Levantarse cada', '5');
  const widget = await view('widget');
  const bounds = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=widget'))!.getBounds());
  const before = await bounds();
  await advance(300);
  await expect(widget.locator('.pill.amber')).toContainText('Levántate');
  await shot(widget, 'alert-1');
  await advance(25);
  await expect(widget.getByText('Levántate y estírate')).toBeVisible();
  expect(await bounds()).not.toEqual(before);
  const up = widget.getByRole('button', { name: 'Ya me levanté' });
  const colors = await up.evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]);
  expect(colors[0]).not.toBe(colors[1]);
  await shot(widget, 'alert-2');
  await widget.getByRole('button', { name: 'Ya me levanté' }).click();
  await expect(widget.locator('.island')).toContainText('De pie');
  await expect.poll(bounds).toEqual(before);
});

test('an unseen break and the next-task question go large to the center', async () => {
  const widget = await view('widget');
  await widget.evaluate(async () => {
    await window.api.run({ type: 'setSettings', patch: { focusMin: 5, shortBreakMin: 2 } });
    for (const title of ['Unit 4', 'Unit 5', 'Unit 6']) await window.api.run({ type: 'addTask', title, goalId: null });
    await window.api.run({ type: 'startTask', id: (await window.api.snapshot()).tasks[0]!.id });
  });
  const bounds = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=widget'))!.getBounds());
  /** The whole card fits in the window. */
  const fits = async () => {
    const box = (await widget.locator('.island').boundingBox())!;
    const { width, height } = await bounds();
    expect(box.width).toBeGreaterThan(550);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
  };
  const corner = await bounds();
  await advance(300);
  await expect(widget.locator('.pill')).toContainText('Descanso corto');
  await advance(25);
  await expect(widget.locator('.card.large')).toContainText('Descanso corto');
  await expect.poll(bounds).not.toEqual(corner);
  await fits();
  await shot(widget, 'break-large');
  await widget.getByRole('button', { name: 'Entendido' }).click();
  await expect.poll(bounds).toEqual(corner);
  await expect(widget.locator('.pill')).toContainText('Descanso corto');

  await advance(125);
  await expect(widget.locator('.card.large')).toContainText('¿Qué vas a hacer ahora?');
  await fits();
  await shot(widget, 'choosing-large');
  await widget.locator('.choice').first().click();
  await expect.poll(bounds).toEqual(corner);
  await expect(widget.locator('.pill')).toContainText('Unit 4');
});

test('a break that is looked at stays in its corner', async () => {
  const widget = await view('widget');
  await widget.evaluate(async () => {
    await window.api.run({ type: 'setSettings', patch: { focusMin: 5, shortBreakMin: 5 } });
    await window.api.run({ type: 'addTask', title: 'Unit 4', goalId: null });
    await window.api.run({ type: 'startTask', id: (await window.api.snapshot()).tasks[0]!.id });
  });
  await advance(300);
  await expect(widget.locator('.pill')).toContainText('Descanso corto');
  await widget.locator('.island').hover();
  await expect.poll(() => widget.evaluate(async () => (await window.api.snapshot()).notice)).toBe(0);
  await advance(50);
  await expect(widget.locator('.card.large')).toHaveCount(0);
});

test('companion and language change everywhere', async () => {
  const settings = await view('settings');
  const widget = await view('widget');
  await settings.getByRole('radio', { name: 'Lobo' }).check();
  await expect(widget.getByRole('img', { name: 'Lobo sentado' })).toBeVisible();
  await settings.getByLabel('Idioma').selectOption('en');
  await expect(settings.getByRole('heading', { name: 'Goals', exact: true })).toBeVisible();
  await expect(widget.locator('.pill')).toContainText("What's next?");
});

test('the widget stretches as one shape and can be reversed halfway', async () => {
  const widget = await view('widget');
  await widget.emulateMedia({ reducedMotion: 'no-preference' });
  const island = widget.locator('.island');
  await expect(island).toHaveCSS('width', '204px');
  /** Records the island's shape on every frame. */
  const record = (ms: number) =>
    widget.evaluate(
      (total) =>
        new Promise<{ t: number; w: number; right: number; friends: number }[]>((done) => {
          const frames: { t: number; w: number; right: number; friends: number }[] = [];
          const from = performance.now();
          const next = () => {
            const box = document.querySelector('.island')!.getBoundingClientRect();
            const friends = [...document.querySelectorAll('.friend')].filter((f) => getComputedStyle(f).opacity !== '0').length;
            frames.push({ t: performance.now() - from, w: box.width, right: box.right, friends });
            if (performance.now() - from < total) requestAnimationFrame(next);
            else done(frames);
          };
          next();
        }),
      ms,
    );
  const opening = record(1600);
  await island.hover();
  const frames = await opening;
  const widths = frames.map((f) => f.w);
  const moving = frames.filter((f) => f.w > 204 && f.w < 339);
  const gaps = moving.slice(1).map((f, i) => Math.round(f.t - moving[i]!.t));
  // Mostly smooth: blur filters once made every frame of this slow.
  gaps.sort((a, b) => a - b);
  expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(20);
  expect(widths.at(-1)).toBeCloseTo(340, 0);
  expect(widths.filter((w) => w > 210 && w < 335).length).toBeGreaterThan(3);
  // A light bounce past the final size, always attached to its corner, with a single companion.
  expect(Math.max(...widths)).toBeGreaterThan(341);
  expect(Math.max(...widths)).toBeLessThan(352);
  expect(new Set(frames.map((f) => Math.round(f.right))).size).toBe(1);
  expect(Math.max(...frames.map((f) => f.friends))).toBe(1);

  await widget.mouse.move(2, 490);
  await expect.poll(async () => (await island.boundingBox())!.width).toBeLessThan(330);
  const back = record(1600);
  await island.hover({ force: true, position: { x: 150, y: 20 } });
  const reversed = (await back).map((f) => f.w);
  expect(reversed.at(-1)).toBeCloseTo(340, 0);
  const jumps = reversed.slice(1).map((w, i) => Math.abs(w - reversed[i]!));
  expect(Math.max(...jumps)).toBeLessThan(80);
});

test('the next-task question waits until the person is back', async () => {
  test.setTimeout(60_000);
  const widget = await view('widget');
  await widget.evaluate(async () => {
    await window.api.run({ type: 'setSettings', patch: { focusMin: 5, shortBreakMin: 1, stayUpMin: 12 } });
    await window.api.run({ type: 'addTask', title: 'Unit 4', goalId: null });
    await window.api.run({ type: 'startTask', id: (await window.api.snapshot()).tasks[0]!.id });
  });
  await advance(302);
  await expect.poll(() => widget.evaluate(async () => (await window.api.snapshot()).timer.phase)).toBe('break');
  await widget.evaluate(() => window.api.run({ type: 'standUp' }));
  await advance(100);
  await expect(widget.locator('.island')).toContainText('De pie');
  // Longer than the question stays open by itself.
  await advance(630);
  await expect(widget.locator('.choice')).toBeVisible({ timeout: 3000 });
});

test('closing the widget quits the app, even with another window open', async () => {
  await view('settings');
  const closed = app.waitForEvent('close', { timeout: 5000 });
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=widget'))!;
    setTimeout(() => win.close());
  });
  await closed;
});
