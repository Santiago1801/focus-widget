# Focus Widget

[![CI](https://github.com/Santiago1801/focus-widget/actions/workflows/ci.yml/badge.svg)](https://github.com/Santiago1801/focus-widget/actions/workflows/ci.yml)

A small floating desktop widget that keeps your current task in sight, runs your pomodoros, reminds you to stand up, and grows a companion as you keep your goal streaks.

![The collapsed widget, the expanded widget and the stand-up alert](docs/images/widget.png)

## What it does

- **Stays out of the way.** A small pill that stretches open on hover. Drag it anywhere on the screen.
- **Runs your pomodoros.** Breaks start on their own, and then it asks which task is next.
- **Looks after your back.** It tells you when to stand up, as often as you choose.
- **Is hard to miss.** If you do not respond to a break, a stand-up alert or the next-task question, it moves to the center of the screen and grows. You choose how long it waits.
- **Keeps one streak per goal.** Set minutes a day and the days that count. Days off do not break a streak.
- **Carries tasks over.** Whatever you did not finish is there the next day.
- **Handles sleep.** If the computer sleeps, focus pauses and that time is never counted.

Choose a cat, a wolf or a dog. It earns a hat at 7 days, a scarf at 21 and glasses at 30. The app is in Spanish by default, and in English from the settings.

![Goals with their streaks, next to the settings](docs/images/goals.png)

## Run it

You need [Node.js](https://nodejs.org) 24 or later.

```bash
git clone https://github.com/Santiago1801/focus-widget.git
cd focus-widget
npm ci
npm run dev
```

To build an installer, which is written to `dist/`:

| System | Command | Status |
| --- | --- | --- |
| Windows | `npm run dist:win` | Built and used on Windows 11 |
| macOS | `npm run dist:mac` | Configured but not tested yet; must run on a Mac |

The installers are not signed, so Windows may warn about them, and Smart App Control may block them.

## Your data

Goals, tasks and progress stay on your computer, in a SQLite file. There is no account, no analytics and no server.

| System | Location |
| --- | --- |
| Windows | `%APPDATA%\Focus Widget\data.db` |
| macOS | `~/Library/Application Support/Focus Widget/data.db` |

Uninstalling on Windows keeps this file.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the app with live reload |
| `npm test` | Tests the rules, storage and sleep handling |
| `npm run test:e2e` | Tests the real app, with temporary data |
| `npm run typecheck` | Checks the types |

Set `FOCUS_WIDGET_DATA` to a folder to run a development copy with its own data.

The rules do not depend on Electron or React, so they can be tested on their own:

```text
src/domain          timer, streaks, back care and placement rules
src/application     the engine, its commands and the interfaces it needs
src/infrastructure  Electron windows, tray and SQLite
src/preload         the only bridge between the windows and the system
src/ui              widget, tasks, goals and settings, in React
```

Built with Electron, TypeScript, React and Vite. Requirements and decisions are in [`odd/tasks/focus-widget.md`](odd/tasks/focus-widget.md).

## Security

To report a vulnerability, follow the [security policy](SECURITY.md). Please do not open a public issue.

## Contributing

Bugs and ideas start as [issues](https://github.com/Santiago1801/focus-widget/issues/new/choose), and every change goes through a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
