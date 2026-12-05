# Motion Platform

Motion Platform is a classroom sandbox and problem book for school mathematics lessons on
motion and work rates. A teacher prepares scenes on a PC. During a lesson, teachers and students use
a PC or interactive whiteboard to change givens, explore the process and record their own solution.

[Open Motion Platform](https://mathplatform.app/motion/)

In **Library → Ready-to-use problems**, choose from 303 interactive classroom problems.
Search by title or problem statement and combine filters for topic, setting and difficulty. Each
card shows the topic, setting, difficulty, an excerpt from the statement and the question.
**Difficulty guide** explains the reasoning expected at each level. Select a card to read the
full statement and view any figures before opening the editable scene.

Open a built-in lesson or create a scene with your own participants, landmarks, stage rules and
question. Edit route landmarks in the scene or enter exact coordinates. Linked settings show
where a quantity is used and edit its original value. The statement follows those givens.
The animation, graph and table share a time cursor. In lessons with inferred values,
**Show calculated values** reveals measurements of the moving scene while the
problem statement keeps its givens and unknowns. Graph and table observations can become
givens. In **Graph** or **Table**, choose **Define motion by graph** to state a motion law from
exact vertices. On a position graph the class can find a speed from its slope.
On a speed graph it can find distance from the areas between the line and the time axis,
then use that distance to find average speed. Work-rate lessons also support daily rates
and answers in days.

Open **Show solution** to read the numbered solution and answer. A timed step can take the scene
to its exact moment. A step can organize the givens and derived values in a table and show how they
enter a calculation. Where supported, choose **Diagram** to read a route diagram, **By time**
to see the readings at key times, or **Graph** to follow a graphical argument. Use **View**
to choose a theme, reading size and interface language for the current device. A lesson link can
also request English with `?lang=en` or Russian with `?lang=ru`.
In the notebook, use **Present to class** to present your own solution all at once or
**Step by step** to reveal one authored step at a time. You can return to editing, including
for questions beyond the solver's coverage.
On a measurement graph, choose **Draw a prediction** to sketch a prediction in the notebook.
Draw or move points with a mouse or by touch, or enter their coordinates. Choose
**Compare with model** to reveal the proved trajectory when one is available.

Use **Print problem statement** in the workbench or a direct lesson link to print the current
statement on A4 with its declared graphs and any available diagram of the givens.

Under **Problem → Problem variants**, prepare cards with new numbers for the same problem.
Verified catalog lessons carry their edited wording into each variant. Inspect the checked givens,
add your own numbers, and open a card as an independent lesson. With at least two checked
variants, use **Instructions for all variants** to add a common classroom instruction, then
print up to two or four cards to an A4 page, with an optional separate answer key.
Cards with longer statements or figures can use extra space. If the authored statement cannot be
checked, choose **Use scene data** to make cards with the generated text while preserving
the original lesson. The set follows the private lesson when you save it or download its file.
An edit to the source can make the set require recalculation. Public copies carry the source problem only.

After one online visit completes the offline download, the production app reopens at `/motion/`
without a connection. On opening, Motion checks for a new build and opens it automatically when
the download completes in time. A slow download or a startup failure opens a saved build instead.
An open lesson keeps running in its current version. Built-in lesson links, device saves, the solver
and problem variants work offline. Account saves, shared copies and the public taskbook require
a connection.

The app keeps a current draft and named versions in the browser. Personal lesson files can carry
the editable scene and notebook to another device. Built-in problems cover route arrivals, path
and separation, water motion, clocks and circular encounters, train passage, changing tank flow
and inverse work rates. On a host with the shared Math Platform account service, teachers can
save private lessons and a draft to their account. They can also share a copy by link or publish
a lesson to the taskbook. Removing a task keeps its original link and recipients' copies available.

## Run locally

Requires Node.js 20.19 or later in the 20.x line, or Node.js 22.12 or later, and npm.

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:4174/motion/`. Use `npm run check` for TypeScript, frontend and Fastify/PostgreSQL
tests, the production build and browser checks. Browser checks use installed Google Chrome when available.
For a machine without Chrome, install Chromium with `npx playwright install chromium`.

The production build is written to `dist/` for the `/motion/` prefix. The default build uses device
storage. Setup for the optional account library is in the linked guide.

### Shared-account demo

With dependencies installed in both Motion and the adjacent `3d-platform` checkout, run
`npm run demo` and open `http://127.0.0.1:4180/motion/`. The command prints the local teacher
credentials. Pass a different shared checkout with `npm run demo -- /path/to/3d-platform`.
Demo accounts and links persist in the ignored `.motion-demo/` directory.
See the [demo guide](docs/local-demo.md).

- [Working agreements](AGENTS.md)
- [Application architecture](docs/architecture.md)
- [Private account library](docs/account-library.md)
- [Sharing and the taskbook](docs/publishing.md)
- [Deployment notes](infra/README.md)
