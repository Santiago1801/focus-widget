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
- S8 Streaks: one per goal. A day counts when the goal's minutes are met. Days off do not break it. Ticking a task adds no minutes, except as in S19; time focused on it does.
- S9 Back care: "cuando levantarme de la silla (evitar dolencias de lumbar)". Alert as in S17. Can be postponed 5 min. After 5 min without input, sitting time restarts.
- S10 If a break and a stand-up alert coincide, show one alert only.
- S11 Settings: "en el widget ocupo un botón para ir a configuraciones directamente". Global focus and break times, back care, widget options.
- S12 Companion: "tres animales un gato, lobo y perro que se pueda seleccionar desde configuraciones". Accessories are earned with streaks: hat 7, scarf 21, glasses 30.
- S13 Platform: "usar un lenaguaje que permita Windows y Mac o que por lo menos sea fácil de migrar". Electron, TypeScript, React, local SQLite.
- S14 Language: Spanish and English, Spanish by default.
- S15 Tray icon, optional start with the system, optional sound, Windows installer. The Mac installer is built and tested on macOS.
- S16 Sleep: "Piensa también cuando la computadora entre en modo suspensión". On suspend, focus pauses at that instant and is saved; time asleep is never credited. On resume the widget says why it is paused and continues with one click. A break that ended while asleep leads to the next-task question. Alerts do not pile up. Sleeping 5 min or more restarts sitting time. A new day carries tasks over and refreshes streaks. If the system never reports the suspension, the gap between ticks reveals it.
- S17 What comes next: "cada que termine algo que se ponga en el centro de la pantalla para decidir en que seguir, igual si es descanso o levantarme", large and at once, until there is a response. Applies to the start and end of a break, the stand-up alert, the end of standing time, and a task that is finished or left. When standing time ends, focus waits for the person instead of continuing by itself. It glides to the center and back while it stretches, in one movement.
- S18 Goals start directly: "si mi meta es enfocarme en los proyectos y tengo 4 horas para dedicarle puede empezar directamente esa meta". Goals planned today with time left are offered next to the tasks. The last session is only as long as what is left.
- S19 Task length: a task of a goal "debe tener su propia duración para que tome en cuenta esa duración como objetivo del día"; with a one-hour meeting in a four-hour goal, "cuando la seleccione para empezar tengo que enfocarme 3 horas nada más". Optional. The task runs for its whole length without breaks. Ticked without having used the timer, it credits its length; if it was timed, the real time counts. Undoing the tick takes it back.
- S20 Leave: "un botón para cancelar la tarea o la meta, esto para pasar a otra más fácilmente". The time already focused is kept and the task stays pending.
- S21 Tracked tasks: tasks "se pueda poner minutos o sean traqueable, es decir que la inicio y me vaya contando cuanto tiempo estoy en esa esa tarea". A task without minutes, or with its minutes used up, counts up without an end and goes on from the time it already had. Breaks as in S24.
- S22 Filters in the next-task question: "para pasar más fácilmente entre tareas y metas". All, goals and tasks, each with its count, when there are both.
- S23 Sitting down: "un botón que indique cuando me sente, para que empiece a tomar en cuenta desde ese punto para saber cuando levantarme". It is in the open widget, while standing and in the stand-up alert. Answering after standing time also counts as sitting down at that moment.
- S24 Breaks pause: "Los descansos son buenos para poder relajar la mente, si una meta me está consumiendo demasiado es bueno tomarse un descanso, pausando la meta mientras se está en descanso". A break comes after each focus session of a goal or a task without minutes, or whenever the person asks. What was in focus is on hold, and when the break ends it is offered again. Skipping goes straight back. A task with minutes, such as a meeting, has no automatic breaks.
- S25 Leaving the computer: "Tengo que salir", for "un evento que haga que tenga que dejar el computador". "Eso debe parar todo y tener un botón de "Estoy de vuelta" que reinicie la meta en que quede, eso debe reiniciar la alarma de descanso y levantarme ya que pude estar de pie todo ese tiempo". It lasts until the person says so, also through sleep and restarts.
- S26 Partial days: "when I start a goal and it has some minutes but i could reach the goal minutes, fill that day with the equivalent percentage". The day's circle fills in proportion to the minutes reached. The streak still needs the full minutes (S8).
- S27 Working while standing: "i could work stand up", so that time must count. The stand-up alert and the standing view offer to work standing when something is in focus: the timer runs and credits the goal, and the usual focus view stays. "I'm up" still pauses (S17). When standing time ends, focus goes on without a question and sitting time starts.
- S28 Stand-up alert during a break: "in that case i could choose if rest o give up and still working". The alert offers to rest or to work standing. Resting stands up and runs the break, starting it if it was waiting. Working standing skips the break and goes on with what it paused, or asks what is next if nothing was.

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
- [x] T10 Start goals directly and task length (S18, S19), inline
- [x] T11 Leave button and everything that ends goes to the center (S17, S20), inline
- [x] T12 Tasks without a length count their time (S21), inline
- [x] T13 Filters by goals and tasks (S22), inline
- [x] T14 Button to say when the person sat down (S23), inline
- [x] T15 Breaks that pause, also on request (S24), inline
- [x] T16 Leaving the computer and returning (S25), inline
- [x] T17 Days fill with the percentage reached (S26), inline
- [x] T18 Work while standing (S27), inline
- [x] T19 Rest or work standing when the alert meets a break (S28), inline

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
- L16 (2026-12-28, user, verbatim): "Si me gusta esa idea, y esta bien lo de la tarea que pueda ir relacionada a una meta pero debe tener su propia duración para que tome en cuenta esa duración como objetivo del día. Ejemplo, si mi meta es enfocarme en los proyectos y tengo 4 horas para dedicarle puede empezar directamente esa meta y pasar 4 horas enfocados en ella, pero también puede pasar que hay una reunión que forma parte de proyectos y quiero asociarle esa hora gastada a la meta del día. Por ende cuando la seleccione para empezar tengo que enfocarme 3 horas nada más". Added S18 and S19. Running a task with a length without breaks, and crediting it on tick only when it was not timed, are Claude's proposals. The database moves to version 2, which 0.1 cannot open.
- L17 (2026-12-28, user, verbatim): "Pone un botón para cancelar la tarea o la meta, esto para pasar a otra más fácilmente, además, cada que termine algo que se ponga en el centro de la pantalla para decidir en que seguir, igual si es descanso o levantarme". Added S20 and rewrote S17: the 20 s wait and its setting are gone. This also closes the open question of L13.
- L18 (2026-12-28, user, verbatim): "No quiero que eso que se va al centro sea instantaneo, quiero una animación que se vea más smooth como actualmente cuando se abre el modal". The window now moves on every frame in time with the island and never changes size. Measured alone on a 144 Hz screen: about 80 places per trip, 7 ms between frames.
- L19 (2026-12-28, user, verbatim): "Hagamos que las tareas se pueda poner minutos o sean traqueable, es decir que la inicio y me vaya contando cuanto tiempo estoy en esa esa tarea". Added S21. Tasks without a length no longer run in focus sessions with breaks: that reading of "o" is Claude's.
- L20 (2026-12-28, user, verbatim): "Agrega filtros en la vista de ahora que vas a hacer, para pasar más fácilmente entre tareas y metas". Added S22.
- L21 (2026-12-28, user, verbatim): "También un botón que indique cuando me sente, para que empiece a tomar en cuenta desde ese punto para saber cuando levantarme, más precisamente". Added S23.
- L22 (2026-12-28, user, verbatim): "Los descansos son buenos para poder relajar la mente, si una meta me está consumiendo demasiado es bueno tomarse un descanso, pausando la meta mientras se está en descanso". Added S24, which corrects the reading in L19. That tasks with minutes run through is Claude's choice.
- L23 (2026-12-28, user, verbatim): "Agreguemos un nuevo botón que sea algo como "Tengo que salir", hace referencia cuando tengo que ir a comer o realizar un mandado es decir un evento que haga que tenga que dejar el computador. Eso debe parar todo y tener un botón de "Estoy de vuelta" que reinicie la meta en que quede, eso debe reiniciar la alarma de descanso y levantarme ya que pude estar de pie todo ese tiempo". Added S25. "Reinicie la meta" is read as going on with it: the time already focused is kept.
- L24 (2026-12-29, user, verbatim): "when I start a goal and it has some minutes but i could reach the goal minutes, fill that day with the equivalent percentage this is because if i could complete that goal I dedicate time to try complete it and i want to track that". Added S26. "Could" is read as "could not". That partial days leave the streak as it was is Claude's choice.
- L25 (2026-12-29, user, verbatim): "When i stand up in the app, pause the timer of the task or goal, but i could work stand up for that reason it is time that it is not countable to the goal's minutes". Added S27. Offering a choice, instead of never pausing, is Claude's reading.
- L26 (2026-12-30, user, verbatim): "There is a insteristing case, something the message "give up" can coincide with rest, in that case i could choose if rest o give up and still working". Added S28. "Give up" is read as "get up", the stand-up alert.
