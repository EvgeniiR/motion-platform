# Application architecture

## Lesson data and time

`src/domain/model.ts` defines the document's scene, givens and question. Lessons store exact
decimal or rational strings. A scalar can also refer to a named parameter or express arithmetic
over scalars. A parameter flags whether it is given in the problem. The model keeps sample
values for live exploration. The solver reads the givens through a separate premise boundary.
`src/domain/units.ts` converts scalar references with rational factors and keeps the original
parameter values and units in the document. Literals use the enclosing units. Rate conversion
includes the scene's authored period.

`src/domain/simulation.ts` compiles an authored scene into piecewise constant-rate intervals.
It advances all actors to the next simultaneous boundary before applying stage changes. It
exposes exact stage events, knots and random access to frame state in minutes. Signed rates feed
coordinates and accumulation. Magnitudes feed distance travelled. Water rates are relative to
the medium until converted to signed shore rates. Cyclic coordinates stay unwrapped in the
model. Tank saturation starts a new interval so a graph follows the physical stock. A conditional
stage remains inactive when the watched actor never reaches its target.

The editor validates and compiles the changed lesson before installing it in the live workspace.
The renderer, graph and table query the same compiled model. The playback controls use a clock
anchor and query the model at the chosen time, including when a frame is missed, reversed or
sought directly. On pause the scene can stay static. Time, playback pace and cursor are session
state. A notebook step can explicitly keep its own exact timestamp.

## Statement, solver and measurement

`src/content/catalog.ts` supplies built-in lessons and generates Russian statements from the
current facts, stages and question. Authors can edit the wording and return to the generated
statement. UI labels are localized in presentation modules while documents preserve authored
names and prose.

`src/solver/solve.ts` derives answers from the known premises and question. Its event arithmetic
uses exact numbers and its supported symbolic cases can eliminate shared affine dependencies.
The solver reports uncertain answers, inconsistencies or unsupported cases explicitly. The
workspace computes its result on request and resets disclosure after scene edits. Playback
measurements and stage navigation support exploration. Automatic answer times are excluded from
event jumps and the notebook remains independent of the solver. When parameters are hidden,
the teacher can explicitly open a sample simulation and its measurements.

## Scene, transport and views

`src/scene/SceneView.tsx` is the boundary between scene data and the projected artwork. Materials
and foreground objects carry visual meaning for the environment. SVG anchors place actors and
landmarks on measured positions. The two named roles on rail landmarks define the physical
span of the bridge. The schematic switch keeps the scale and removes decorative
layers. HTML controls and readings make actions and quantities available through accessibility
roles and keyboard focus.

`src/timeline/Timeline.tsx` owns transport state, range controls and animation time.
`src/timeline/Views.tsx` uses the simulation's interval knots to draw piecewise lines and shares
the current state with the chart cursor and table. Both views can seek the timeline. Teachers can
enter, edit and remove observed coordinates, distances or stock values via `src/observations/ObservationEditor.tsx`. These exact points are
stated facts. `src/observations/equations.ts` feeds supported observations into the solver's
affine equations. A graph alone leaves isolated givens at their stated times.

`src/app/App.tsx` connects document edits, workspace views, transport, solution and library.
`src/app/Workspace.tsx` publishes exact frame changes to the active scene and measurement view.
The statement editor and device storage consume document updates.
`src/notebook/` implements student-authored text, formulas, tables and graphs. Steps can keep a
fixed time or name a stage with its recorded time. Stage edits preserve the old attachment and
offer to update it to the new event time.

## Device storage

`src/library/storage.ts` validates versioned documents at the storage boundary. The draft and
named snapshots have app-specific keys under `mathplatform.motion.`. Writes keep existing
snapshots and detect a draft changed by another tab. The library previews a saved or built-in
lesson before the teacher chooses to open it. The version 2 document includes authored wording and
structured notebook steps. The reader upgrades version 1 text steps on load. Playback and
automatic solution disclosure are kept in memory.

## Verification

`npm run check` covers type checking, unit tests, the build and Playwright scenarios. The browser
suite checks the chase against independent arithmetic. At 60 minutes the riders are at 12 and
9 km when M is 6 km. Changing M to 9 km moves the second start from minute 30 to minute 45
and its position at minute 60 to 4.5 km. The meeting moves from minute 90 and 18 km to
minute 135 and 27 km.

For a local profile of the production build, run `npm run build` and start `npm run preview`.
Use a separate terminal for the profile tests.

```sh
mkdir -p /tmp/motion-qa
MOTION_PROFILE=1 MOTION_QA_DIR=/tmp/motion-qa npm run test:e2e -- playback-performance.spec.ts --workers 1
```

The profile plays a road scene with eight actors, twenty landmarks and the graph open. It samples
browser animation-frame intervals for at least 30 seconds after a two-second warm-up. The touch
sample measures the browser pointer timestamp through the next paint opportunity after a tap
switches illustration mode. The reports describe the browser and viewport. Measurements on a
physical whiteboard require its actual display and input hardware.
