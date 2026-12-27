# Focus widget: first version

Objective: floating desktop widget (Windows first, Mac ready) with pomodoro, tasks, goal streaks and back care.
Delivery: one pull request per change, linked to an issue. Tests: `npm test` (Vitest), `npm run test:e2e` (Playwright).
Design: Glass style, agreed on sketches before the first version.

## Specs

- S1 Window: "Debe ser visible y que se pueda acomodar donde yo quiera en la pantalla". Always on top, draggable, remembers its place, snaps to edges.
- S2 Collapsed view: "creemos una vista colpasada con el fin de que no abarque mucho espacio en la pantalla y que si hago hover se expanda para poder ver todas las opciones". Hover delay: 200 ms.
- S3 Timer: "que la misma app funcione como un pomodoro". Time comes from timestamps, not counted seconds, and is recovered on reopen. Suspending the computer pauses focus.
- S4 Breaks: "Arranca solo". When a break ends, ask "cual es la siguiente tarea a realizar".
- S5 Tasks: "agreguemos un modulo de tareas para ir apuntando tareas, esto debe salir también en el widget y cuantas he realizado, además, si le doy click debe abrir un modal con las tareas y si quiero agregar otra". A task may belong to a goal or to none.
- S6 Carry-over: unfinished tasks "pasan solas" to the next day.
- S7 Goals: name, minutes a day, focus session (global or own), days of the week. Create, edit (keeps the streak), delete (asks first).
- S8 Streaks: one per goal. A day counts when the goal's minutes are met. Days off do not break it. Ticking a task adds no minutes; time focused on it does.
- S9 Back care: "cuando levantarme de la silla (evitar dolencias de lumbar)". Alert escalates: color, then S17. Can be postponed 5 min. After 5 min without input, sitting time restarts.
- S10 If a break and a stand-up alert coincide, show one alert only.
- S11 Settings: "en el widget ocupo un botón para ir a configuraciones directamente". Global focus and break times, back care, widget options.
- S12 Companion: "tres animales un gato, lobo y perro que se pueda seleccionar desde configuraciones". Accessories are earned with streaks: hat 7, scarf 21, glasses 30.
- S13 Platform: "usar un lenaguaje que permita Windows y Mac o que por lo menos sea fácil de migrar". Electron, TypeScript, React, local SQLite.
- S14 Language: Spanish and English, Spanish by default.
- S15 Tray icon, optional start with the system, optional sound, Windows installer. The Mac installer is built and tested on macOS.
- S16 Sleep: "Piensa también cuando la computadora entre en modo suspensión". On suspend, focus pauses at that instant and is saved; time asleep is never credited. On resume the widget says why it is paused and continues with one click. A break that ended while asleep leads to the next-task question. Alerts do not pile up. Sleeping 5 min or more restarts sitting time. A new day carries tasks over and refreshes streaks. If the system never reports the suspension, the gap between ticks reveals it.
- S17 Unanswered notices: "Si no hay interacción, que se ponga en el centro de la pantalla y se haga grande que sea visible lo que tengo que hacer". Applies to breaks, the stand-up alert and the next-task question, after 20 s (configurable). In the corner, hovering counts as a response to a break or a question; the stand-up alert needs one of its buttons.

## Tasks

- [x] T1 Window behaviour and app shell (S1, S2, S13), inline
- [x] T2 Domain rules with tests (S3, S4, S6, S8, S9, S10, S16), inline
- [x] T3 SQLite storage and application engine (S3 to S10, S16), inline
- [x] T4 Widget and tasks window (S2 to S6, S9 to S12, S14), inline
- [x] T5 Goals and settings window (S7, S8, S11, S12, S14), inline
- [x] T6 Tray, start with the system, sound (S15), inline
- [x] T7 End-to-end tests (S2, S4, S5, S7), inline
- [x] T8 Windows installer, Mac config (S13, S15), inline
- [x] T9 Unanswered notices go large to the center (S9, S17), inline

## Log

- L1 (2026-12-27, original request, verbatim): "Planeamos esta app para escritorio, quiero una app estilo juego para llevar la racha de metas que me propongo. La idea es que pueda ir poniendo metas y configurando tiempos, para que la misma app funcione como un pomodoro, que haya configuraciones globales como tiempos de descanso y cuando levantarme de la silla (evitar dolencias de lumbar). Debe ser visible y que se pueda acomodar donde yo quiera en la pantalla para ir pudiendo ver en que tarea debería estar enfocado y el tiempo que lleva, además, de las diferentes alarmas visiuales que debe tener como el tiempo de descanso, el levantarme de la silla o preguntar cual es la siguiente tarea a realizar. Lo pienso algo estilo widget de apple pero para desktop, podemos empezar con bocetos en /design para ir definiendo el diseño y para una mejor planeación has preguntas"
- L2 (2026-12-27): design closed ("Demoslo por cerrado y empecemos el plan técnico"), technical plan approved ("Start the plan").
- L3: Engram mirror pending: Engram cannot resolve this project from the session folder.
- L4: all tasks run inline: each one builds on the previous, so there are no independent units to parallelize.
- L5 (2026-12-27, user, verbatim): "Piensa también cuando la computadora entre en modo suspensión". Added S16.
- L6: system blur (acrylic) applies to the whole window and forces near-square corners, so the widget uses a dark translucent background to keep the rounded design.
- L7: ticking the task in focus leads to the next-task question, as in L1.
- L8: evidence: 52 unit tests and 4 end-to-end tests pass; the packaged app starts and creates its database. Rules and tests were written together, so no separate RED run was recorded.
- L9: pending, by hand: real mouse hover, drag and click-through, a real suspension, two monitors with different scales, the installer itself, and everything on macOS.
- L10 (2026-12-27, user, verbatim): "no me gusta la animación del hover cuando se hace más grande, quiero algo más al estilo de apple con su isla dinámica". The widget is now one shape that stretches with a spring; the companion travels between sizes. Blur was tried and removed: it dropped frames to 20-80 ms, against 7 ms without it. Released as 0.1.1.
- L11 (2026-12-27): Windows Smart App Control can block the unsigned installer. Signing it is pending.
- L12 (2026-12-27, user, verbatim): "has un buen readme y has las protecciones respectivas para publicar en mi github como público". Added the README, security policy, CI, Dependabot and ignore rules for credentials and databases. `tar` is overridden to 8.x to close a high severity advisory in the packaging tools; 7 moderate ones remain there, none in what is installed.
- L13 (2026-12-27): an independent review found four defects, fixed in 0.1.2: a failed save could block every later one; closing the widget left the app failing in the background; the next-task question could be missed while standing or during an alert; and focus still said standing after a long sleep or a restart. Each has a test. Open product question: focus resumes when standing time ends even if the person has not come back.
- L14 (2026-12-27, user, verbatim): "Si, publícalo y agrega la licencia MIT, todo cambio y errores de se deben hacer por PR y Issues". The public history starts at the first version.
- L15 (2026-12-27, user, verbatim): "Hay veces que no me percato cuando cambia, ejemplo, a descanso o levantarme. Si no hay interacción, que se ponga en el centro de la pantalla y se haga grande que sea visible lo que tengo que hacer". Added S17. One setting replaces the two alert times, so the step that grew in the corner is gone. The 20 s, and using the screen where the pointer is, are Claude's proposals.
