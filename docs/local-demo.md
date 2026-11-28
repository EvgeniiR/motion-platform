# Shared-account demo

Install Motion dependencies with `npm ci`. The demo also uses an existing checkout of
`3d-platform` with its dependencies installed using that checkout's `npm ci`.

```sh
npm run demo
```

Open `http://127.0.0.1:4180/motion/`. The launcher finds a sibling `3d-platform` checkout.
Use `npm run demo -- /path/to/3d-platform` to supply a different path. The terminal prints
the demo teacher email and its locally generated password. In Motion, open **Библиотека**,
choose **Мои задачи**, then **В аккаунте** to sign in with these credentials and try private
saves. Open a guest window to try a shared link or browse the taskbook. The launcher prints links to two original built-in lessons when the
publication API is available. A task removed from the taskbook remains openable using its
direct link, including after a restart with the same demo data.

The command runs the shared Fastify app and its password sign-in with embedded PostgreSQL
stored in the ignored, owner-only `.motion-demo/` directory. It applies both applications'
migrations and serves the compiled Motion assets at their usual paths. The account is created through the shared registration and confirmation
routes. The demo's mail callback collects that local confirmation before the listener starts.
The running demo offers password sign-in for the printed account. The worker starts with an
isolated environment and leaves OAuth unconfigured. All
HTTP routes listen on loopback port 4180. Compiled assets live in a temporary
`motion-account-demo-*` directory. The ordinary `npm run dev` command still runs the
standalone Motion app on port 4174.

Press **Ctrl+C** to close the host and remove its temporary build. Restart with the same
demo data directory to keep the account, cloud drafts, publications and previously issued
guest links. To try a clean separate database, pass `--data-dir /path/to/empty-directory`.
Choose an owner-only directory. If a forced termination leaves a `running.lock`, check that
the process ID recorded there has stopped before removing only that lock file.

Browser drafts and named device lessons stay in browser storage for this origin. The adjacent
checkout is loaded as source with its own dependencies. The command leaves its files and the
regular Motion build directory untouched.

## Verify account email and return flows

The dedicated browser check uses the production Motion build and a sibling checkout with
Motion-aware shared authentication. Install dependencies in both checkouts, then run:

```sh
npm run test:e2e:account-journey
```

Set `MOTION_SHARED_PLATFORM=/path/to/3d-platform` to use a specific shared-host checkout.
The check listens on loopback port 4286. Set `MOTION_ACCOUNT_JOURNEY_PORT` to an unused test
port if needed. It builds Motion in a temporary directory and starts each scenario with
its own in-memory PostgreSQL database. The test process captures the actual service letters
in memory and follows their links in Chromium. The OAuth return scenario simulates provider
consent locally and uses the shared host for the callback and session. The ordinary
`npm run check` workflow can still run from Motion alone.
