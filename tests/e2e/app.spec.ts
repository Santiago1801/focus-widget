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
  await tasks.getByLabel('Minutos').fill('5');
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
  await widget.locator('.choice', { hasText: 'Apuntes' }).click();
  await expect(widget.getByText('1 de 2 hechas')).toBeVisible();
  await shot(widget, 'focus');
  await widget.mouse.move(2, 490);
  await shot(widget, 'pill-focus');

  await advance(150);
  await expect(settings.locator('.week .partial')).toHaveAttribute('title', /^5\d%$/);
  await shot(settings, 'partial-day');
  await advance(150);
  await expect(widget.locator('.card.large')).toContainText('Descanso corto');
  await expect(settings.locator('.week .met')).toHaveAttribute('title', '100%');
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

test('stand-up alert goes to the center', async () => {
  const settings = await view('settings');
  await setNumber(settings, 'Levantarse cada', '5');
  const widget = await view('widget');
  const bounds = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=widget'))!.getBounds());
  const before = await bounds();
  await advance(300);
  await expect(widget.getByText('Levántate y estírate')).toBeVisible();
  await expect.poll(bounds).not.toEqual(before);
  const up = widget.getByRole('button', { name: 'Ya me levanté' });
  const colors = await up.evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]);
  expect(colors[0]).not.toBe(colors[1]);
  await shot(widget, 'alert-2');
  await widget.getByRole('button', { name: 'Ya me levanté' }).click();
  await expect(widget.locator('.island')).toContainText('De pie');
  await expect.poll(bounds).toEqual(before);
});

test('working while standing keeps the task in sight and its time running', async () => {
  const widget = await view('widget');
  await widget.evaluate(async () => {
    await window.api.run({ type: 'setSettings', patch: { standEveryMin: 5 } });
    await window.api.run({ type: 'addTask', title: 'Unit 4', goalId: null, minutes: 25 });
    await window.api.run({ type: 'startTask', id: (await window.api.snapshot()).tasks[0]!.id });
  });
  await advance(300);
  await expect(widget.locator('.card.amber')).toBeVisible();
  await shot(widget, 'alert-focus');
  await widget.getByRole('button', { name: 'Trabajar de pie' }).click();
  await expect(widget.locator('.island')).toContainText('Unit 4');
  await advance(60);
  await widget.mouse.move(2, 490);
  await widget.locator('.island').hover();
  await expect(widget.getByText(/^De pie: /)).toBeVisible();
  await expect(widget.locator('.time strong')).toHaveText(/^6:/);
  await shot(widget, 'focus-standing');
});

test('a stand-up alert during a break lets the person rest or work standing', async () => {
  const widget = await view('widget');
  await widget.evaluate(async () => {
    await window.api.run({ type: 'setSettings', patch: { focusMin: 5, shortBreakMin: 1, standEveryMin: 5 } });
    await window.api.run({ type: 'addGoal', goal: { name: 'Proyectos', minutes: 240, focusMin: null, days: Array(7).fill(true) } });
    await window.api.run({ type: 'startGoal', id: (await window.api.snapshot()).goals[0]!.id });
  });
  await advance(301);
  const alert = widget.locator('.card.amber');
  await expect(alert).toContainText('Descanso corto');
  await expect(alert.getByRole('button', { name: 'Descansar' })).toBeVisible();
  await shot(widget, 'alert-break');
  await alert.getByRole('button', { name: 'Trabajar de pie' }).click();
  await expect(alert).toHaveCount(0);
  await expect(widget.locator('.pill')).toContainText('Proyectos');
});

test('whatever ends, what comes next is large in the center', async () => {
  const widget = await view('widget');
  await widget.evaluate(async () => {
    await window.api.run({ type: 'setSettings', patch: { focusMin: 5, shortBreakMin: 2 } });
    for (const title of ['Unit 4', 'Unit 5', 'Unit 6']) await window.api.run({ type: 'addTask', title, goalId: null, minutes: 5 });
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
  await expect(widget.locator('.card.large')).toContainText('Descanso corto');
  await expect.poll(bounds).not.toEqual(corner);
  await fits();
  await shot(widget, 'break-large');
  await widget.getByRole('button', { name: 'Entendido' }).click();
  await expect.poll(bounds).toEqual(corner);
  await expect(widget.locator('.pill')).toContainText('Descanso corto');

  await advance(120);
  await expect(widget.locator('.card.large')).toContainText('¿Qué vas a hacer ahora?');
  await fits();
  await shot(widget, 'choosing-large');
  await widget.locator('.choice').first().click();
  await expect.poll(bounds).toEqual(corner);
  await expect(widget.locator('.pill')).toContainText('Unit 4');

  await widget.mouse.move(2, 490);
  await widget.locator('.island').hover();
  await expect(widget.getByRole('button', { name: 'Dejar y elegir otra' })).toBeVisible();
  await shot(widget, 'focus-cancel');
  await widget.getByRole('button', { name: 'Dejar y elegir otra' }).click();
  await expect(widget.locator('.card.large .choice')).toHaveCount(3);
  await expect.poll(bounds).not.toEqual(corner);
  await widget.locator('.choice', { hasText: 'Unit 5' }).click();
  await expect(widget.locator('.pill')).toContainText('Unit 5');

  await widget.evaluate(() => window.api.run({ type: 'standUp' }));
  await expect.poll(bounds).toEqual(corner);
  await advance(181);
  await expect(widget.locator('.card.large')).toContainText('¿Seguimos con esto?');
  await expect(widget.locator('.card.large')).toContainText('de 5 min');
  await fits();
  await shot(widget, 'back-large');
  await widget.getByRole('button', { name: 'Continuar' }).click();
  await expect.poll(bounds).toEqual(corner);
  await expect(widget.locator('.pill')).toContainText('Unit 5');
});

test('a goal starts with one click, without the hour its meeting takes', async () => {
  const widget = await view('widget');
  await widget.evaluate(async () => {
    const days = Array(7).fill(true);
    await window.api.run({ type: 'addGoal', goal: { name: 'Proyectos', minutes: 240, focusMin: 50, days } });
    await window.api.run({ type: 'addGoal', goal: { name: 'Inglés', minutes: 30, focusMin: null, days } });
  });
  await widget.locator('.island').hover();
  await widget.locator('.tasks-row').click();
  const tasks = await view('tasks');
  for (const [title, length] of [['Reunión', '60'], ['Correos', ''], ['Informe', '']] as const) {
    await tasks.getByLabel('Nueva tarea').fill(title);
    await tasks.getByLabel('Meta').selectOption({ label: 'Proyectos' });
    await tasks.getByLabel('Minutos').fill(length);
    await tasks.getByRole('button', { name: 'Agregar' }).click();
    await expect(tasks.getByText(title, { exact: true })).toBeVisible();
  }
  await expect(tasks.getByText('Proyectos, 60 min')).toBeVisible();
  await expect(tasks.getByText('Sin minutos, la tarea cuenta el tiempo que le dedicas.')).toBeVisible();
  await shot(tasks, 'tasks-minutes');
  await widget.mouse.move(2, 490);
  await widget.locator('.island').hover();
  const goal = widget.locator('.choice', { hasText: 'Meta, 180 min + 60 en tareas' });
  await expect(goal).toBeVisible();
  const box = (await widget.locator('.island').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(636);
  await shot(widget, 'choosing-goals');
  // Filters tell goals from tasks, and the card stays the same size.
  const kinds = async (goals: number, all: number) => {
    await expect(widget.locator('.choice')).toHaveCount(all);
    await expect(widget.locator('.choice', { hasText: 'Meta, ' })).toHaveCount(goals);
    expect((await widget.locator('.island').boundingBox())!.height).toBe(box.height);
  };
  await kinds(2, 5);
  await widget.getByRole('button', { name: 'Metas 2' }).click();
  await kinds(2, 2);
  await shot(widget, 'filter-goals');
  await widget.getByRole('button', { name: 'Tareas 3', exact: true }).click();
  await kinds(0, 3);
  await widget.getByRole('button', { name: 'Todo 5' }).click();
  await kinds(2, 5);
  // Choices that do not fit are reached by scrolling.
  await widget.locator('.choice', { hasText: 'Informe' }).scrollIntoViewIfNeeded();
  await expect(widget.locator('.choice', { hasText: 'Informe' })).toBeInViewport();
  await goal.click();
  await expect(widget.locator('.title')).toHaveText('Proyectos');
  await expect(widget.locator('.time')).toContainText('de 50');
  await widget.getByRole('button', { name: 'Dejar y elegir otra' }).click();
  await expect(widget.locator('.card.large')).toContainText('Proyectos');
  await shot(widget, 'choosing-goals-large');
  const large = (await widget.locator('.island').boundingBox())!;
  expect(large.y).toBeGreaterThanOrEqual(0);
  expect(large.y + large.height).toBeLessThanOrEqual(660);
});

test('the widget glides to the center and back instead of jumping', async () => {
  const widget = await view('widget');
  await widget.emulateMedia({ reducedMotion: 'no-preference' });
  await widget.evaluate(async () => {
    await window.api.run({ type: 'addTask', title: 'Unit 4', goalId: null });
    await window.api.run({ type: 'startTask', id: (await window.api.snapshot()).tasks[0]!.id });
  });
  /** Every place the window goes through after a command. */
  const path = async (type: 'cancel' | 'seen') => {
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=widget'))!;
      const g = globalThis as unknown as { path: Electron.Rectangle[] };
      g.path = [win.getBounds()];
      win.removeAllListeners('move');
      win.on('move', () => g.path.push(win.getBounds()));
    });
    await widget.evaluate((t) => window.api.run({ type: t }), type);
    await widget.waitForTimeout(1800);
    return app.evaluate(() => (globalThis as unknown as { path: Electron.Rectangle[] }).path);
  };
  const smooth = (places: Electron.Rectangle[]) => {
    const [first, last] = [places[0]!, places.at(-1)!];
    const total = Math.hypot(last.x - first.x, last.y - first.y);
    expect(total).toBeGreaterThan(200);
    expect(new Set(places.map((p) => `${p.x} ${p.y}`)).size).toBeGreaterThan(15);
    const steps = places.slice(1).map((p, i) => Math.hypot(p.x - places[i]!.x, p.y - places[i]!.y));
    expect(Math.max(...steps)).toBeLessThan(total / 4);
    // Resizing a transparent window makes it flicker.
    expect(new Set(places.map((p) => `${p.width} ${p.height}`)).size).toBe(1);
  };
  const there = await path('cancel');
  smooth(there);
  const card = (await widget.locator('.island').boundingBox())!;
  const area = await app.evaluate(({ screen }) => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea);
  const end = there.at(-1)!;
  expect(Math.abs(end.x + card.x + card.width / 2 - (area.x + area.width / 2))).toBeLessThan(2);
  expect(Math.abs(end.y + card.y + card.height / 2 - (area.y + area.height / 2))).toBeLessThan(2);
  const back = await path('seen');
  smooth(back);
  expect(back.at(-1)).toEqual(there[0]);
});

test('a break pauses the goal, and then offers to go on with it', async () => {
  const widget = await view('widget');
  await widget.evaluate(async () => {
    await window.api.run({ type: 'setSettings', patch: { focusMin: 5, shortBreakMin: 1 } });
    await window.api.run({ type: 'addGoal', goal: { name: 'Proyectos', minutes: 240, focusMin: null, days: Array(7).fill(true) } });
    await window.api.run({ type: 'startGoal', id: (await window.api.snapshot()).goals[0]!.id });
  });
  await widget.locator('.island').hover();
  await expect(widget.getByText('Descanso en 5 min')).toBeVisible();
  await shot(widget, 'focus-break');
  await widget.getByRole('button', { name: 'Descansar' }).click();
  await expect(widget.locator('.island')).toContainText('En pausa: Proyectos');
  await advance(61);
  const large = widget.locator('.card.large');
  await expect(large).toContainText('¿Seguimos con esto?');
  await widget.getByRole('button', { name: 'Continuar' }).click();
  await expect(widget.locator('.pill')).toContainText('Proyectos');
  await advance(300);
  await expect(large).toContainText('En pausa: Proyectos');
  await shot(widget, 'break-held');
  await widget.getByRole('button', { name: 'Saltar' }).click();
  await expect(large).toHaveCount(0);
  await expect(widget.locator('.pill')).toContainText('Proyectos');
});

test('leaving stops everything, and returning goes on with the goal', async () => {
  const widget = await view('widget');
  await widget.evaluate(async () => {
    await window.api.run({ type: 'addGoal', goal: { name: 'Proyectos', minutes: 240, focusMin: null, days: Array(7).fill(true) } });
    await window.api.run({ type: 'startGoal', id: (await window.api.snapshot()).goals[0]!.id });
  });
  await advance(100);
  await widget.locator('.island').hover();
  await expect(widget.getByText('Descanso en 24 min')).toBeVisible();
  await shot(widget, 'focus-leave');
  await widget.getByRole('button', { name: 'Tengo que salir' }).click();
  const large = widget.locator('.card.large');
  await expect(large).toContainText('En pausa: Proyectos');
  await advance(100);
  await expect(large.locator('.time')).toHaveText(/^1:4\d$/);
  await shot(widget, 'away');
  await widget.getByRole('button', { name: 'Estoy de vuelta' }).click();
  await expect(widget.locator('.pill')).toContainText('Proyectos');
  await widget.mouse.move(2, 490);
  await widget.locator('.island').hover();
  await expect(widget.getByText('Descanso en 25 min')).toBeVisible();
  await expect(widget.getByText('Levántate en 45 min')).toBeVisible();
  await widget.getByRole('button', { name: 'Dejar y elegir otra' }).click();
  await expect(large).toContainText('¿Qué vas a hacer ahora?');
  await shot(widget, 'choosing-leave');
  await large.getByRole('button', { name: 'Tengo que salir' }).click();
  await widget.getByRole('button', { name: 'Estoy de vuelta' }).click();
  await expect(large).toContainText('¿Qué vas a hacer ahora?');
});

test('a task without minutes counts its time up and keeps it', async () => {
  const widget = await view('widget');
  await widget.locator('.island').hover();
  await widget.getByLabel('Nueva tarea').fill('Correos');
  await widget.getByRole('button', { name: 'Agregar' }).click();
  await expect(widget.locator('.choice')).toContainText('cuenta el tiempo');
  await widget.locator('.choice').click();
  await advance(150);
  await expect(widget.locator('.time')).toHaveText(/^2:3\d ?dedicados$/);
  await expect(widget.locator('.card .bar')).toHaveCount(0);
  await shot(widget, 'tracking');
  await expect(widget.getByText('Levántate en 43 min')).toBeVisible();
  await widget.getByRole('button', { name: 'Me senté' }).click();
  await expect(widget.getByText('Levántate en 45 min')).toBeVisible();
  await expect(widget.getByRole('button', { name: 'Pausar' })).toBeVisible();
  await widget.getByRole('button', { name: 'Dejar y elegir otra' }).click();
  await expect(widget.locator('.choice')).toContainText('2 min dedicados');
  await widget.locator('.choice').click();
  await expect(widget.locator('.pill-value')).toHaveText(/^2:[34]\d$/);
});

test('companion and language change everywhere', async () => {
  const settings = await view('settings');
  const widget = await view('widget');
  await settings.getByRole('radio', { name: 'Lobo' }).click();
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
    await window.api.run({ type: 'addTask', title: 'Unit 4', goalId: null, minutes: 5 });
    await window.api.run({ type: 'startTask', id: (await window.api.snapshot()).tasks[0]!.id });
  });
  await advance(302);
  await expect.poll(() => widget.evaluate(async () => (await window.api.snapshot()).timer.phase)).toBe('break');
  await widget.evaluate(() => window.api.run({ type: 'standUp' }));
  await advance(100);
  await expect(widget.locator('.island')).toContainText('De pie');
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
