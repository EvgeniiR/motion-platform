# Motion Platform

Motion Platform is a classroom sandbox and problem book for school mathematics lessons on
motion and work rates. A teacher prepares scenes on a PC. During a lesson, teachers and students use
a PC or interactive whiteboard to change givens, explore the process and record their own solution.

Open a built-in lesson or create a scene with your own participants, landmarks, stage rules and
question. The statement updates with the scene. Move through the animation, graph and table with
one time cursor. Graph and table observations can become givens. The notebook stays editable
throughout, including for questions beyond the solver's coverage. Open the automatic answer or
worked explanation when the class is ready.

The app keeps a current draft and named versions in the browser. Built-in problems include a
bicycle chase, water motion, clock hands and a tank with changing flow.

## Run locally

Requires Node.js 20.19 or later in the 20.x line, or Node.js 22.12 or later, and npm.

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:4174/motion/`. Use `npm run check` for TypeScript, unit tests, the
production build and browser checks. Browser checks use installed Google Chrome when available.
For a machine without Chrome, install Chromium with `npx playwright install chromium`.

The production build is written to `dist/` for the `/motion/` prefix. Shared account sign-in,
cloud library and publishing are planned for the Math Platform deployment.

- [Working agreements](AGENTS.md)
- [Application architecture](docs/architecture.md)
- [Deployment notes](infra/README.md)
