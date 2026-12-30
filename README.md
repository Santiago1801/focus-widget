# Focus Widget

[![CI](https://github.com/Santiago1801/focus-widget/actions/workflows/ci.yml/badge.svg)](https://github.com/Santiago1801/focus-widget/actions/workflows/ci.yml)

A small floating desktop widget that keeps your current task in sight, runs your pomodoros, reminds you to stand up, and grows a companion as you keep your goal streaks.

![The collapsed widget, the expanded widget and the stand-up alert](docs/images/widget.png)

## What it does

- **Stays out of the way.** A small pill that stretches open on hover. Drag it anywhere on the screen.
- **Runs your pomodoros.** A break pauses what you are doing, on its own or when you ask for one, and then it offers to go on. Leave a task at any time to pick another; its time is kept.
- **Looks after your back.** It tells you when to stand up, as often as you choose. Walk and focus pauses, or work standing and the time keeps counting.
- **Is hard to miss.** When something ends, or it is time to stand up, it moves to the center of the screen and grows until you respond.
- **Keeps one streak per goal.** Start a goal with one click, or a task that belongs to it. A task with its own length takes its part of the goal's day; without one, it counts the time you spend on it. Set minutes a day and the days that count. Days off do not break a streak. A day you started but did not finish fills up to the percentage you reached; only a full day counts for the streak.
- **Carries tasks over.** Whatever you did not finish is there the next day.
- **Waits for you.** Say that you have to go and everything stops. Say that you are back and it goes on, with the break and the stand-up alert starting over.
- **Handles sleep.** If the computer sleeps, focus pauses and that time is never counted.

Choose a cat, a wolf or a dog. It earns a hat at 7 days, a scarf at 21 and glasses at 30. The app is in Spanish by default, and in English from the settings.

![Goals with their streaks, next to the settings](docs/images/goals.png)

## Download

**[Download the latest version for Windows](https://github.com/Santiago1801/focus-widget/releases/latest)**: open the `.exe` file listed under Assets.

The installer is not signed, so Windows may warn about it, and Smart App Control may block it. If it does, build the app from the source code as shown below.

## Run it from the source code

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
