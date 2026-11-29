# Deployment

The intended host is the existing Math Platform server in Yandex Cloud, with `mathplatform.app`
served by the existing Caddy instance. The working application prefix is `/motion/`, with
`/motion/api/` for private lesson data and public snapshots and the existing `/api/auth/` routes for shared sign-in. Confirm the public application prefix before publishing links that users will rely on.

## Shared host routing

- Add the motion routes to the shared Caddy configuration in the `3d-platform` deployment before
  its catch-all redirect. Canonicalize `/motion` to `/motion/`. Use the application prefix in the
  build, generated links and asset URLs. Exclude API requests and missing assets from the page fallback.
- Plan the Caddy rollout explicitly. The existing release workflow uploads the Compose file and
  static publisher and uses the Caddyfile already on the server.
- Keep `/stereometry/`, its root `/api/*`, and the existing root routes serving their current clients.
  Caddy already owns TLS and ports 80 and 443. Connect any new upstream to it privately.
- Give the motion build its own assets and product configuration. Select a health check appropriate
  to the service that handles motion data and verify it alongside the public application URL.

## Browser state on the shared origin

The shared host registers the stereometry service worker at scope `/` to support existing root
links. The updated worker handles only the root and stereometry shell navigations, and only caches
assets under `/stereometry/assets/`. Activation keeps the active stereometry asset cache and
removes its retired shell cache. Motion navigations pass through to normal browser and host
routing, and the worker leaves caches outside stereometry intact.

A profile still controlled by the previous worker can fall back to stereometry during a failed
Motion navigation. Deploy the updated worker with the Motion build. Open both subjects in a
profile with the previous worker, wait for the controller to change, then check both subjects
online and offline. If Motion adds a
service worker, scope it to `/motion/`.

Treat both apps as part of the same browser trust boundary. Use app-specific browser storage names
for drafts, saved lessons and device settings. Motion keeps its explicit language choice under
`mathplatform.motion.locale` and its last detected language under
`mathplatform.motion.locale.detected`. A build with `VITE_MOTION_CLOUD=true` can ask the existing
shared `GET /api/locale` for its default. The response is `{ "country": "KZ" }` with a two-letter
uppercase country code, or `{ "country": null }` when the host cannot locate the request. Keep this
root route on the shared backend and preserve its `private, no-store` response header. Motion
sends no credentials, skips the request offline and uses the browser fallback on older hosts.

## Accounts and lesson storage

The private library uses the existing Math Platform sign-in service and PostgreSQL database.
Enable the feature only after mounting the Motion plugin and installing both same-origin API
routes. Each subject owns its draft and library for the same account. Motion keeps its
documents, drafts and migration journal in the `motion` schema. See the [API contract](../docs/api.md)
and [the decision record](../docs/adr.md).

Deploy the Motion API and browser together for new teaching formats. Event facts use private
document version 4 and public snapshot version 3. Graph givens and independent work comparisons
use private version 5 and public version 4. Authored graph references that store the first stage
after a group use private version 6 and public version 5. Explicit route artwork also uses public
version 5 and retains the private document version required by the teaching data. Saved problem
variants use private version 7. Average-speed questions, explicit stock-target answer units,
and neutral route markers use private version 8 and public version 6. Independent quantities,
per-participant currents, named trials, coordinate-only encounter answers, repeated route rules,
whole-number domains and named equalities use private version 9 and public version 7. Local lesson
files and the private account library use version 10 for pupil graph predictions and structured
notebook observations. Public snapshots omit predictions and structured observation metadata,
with their version determined by the remaining content. Keep a compatible API available to read
each format after teachers save it. Existing records and links keep their stored formats.

The taskbook and unlisted copy links read immutable snapshots through the Motion API.
The application sets a no-referrer policy. Keep unlisted tokens out of shared access
and proxy logs by redacting token paths, copy-link query parameters and referrers. The
Fastify Motion plugin redacts its route logs for unlisted reads and revocations. Include
logging around browser entry URLs and proxy errors in the host rollout checks.

For native account creation, password recovery and password changes, roll out the shared auth
routes with the [account lifecycle capabilities](../docs/api.md#shared-account-lifecycle).
Configure the shared host's mail delivery before enabling account access. In release checks,
verify delivery for both subjects and confirm that no authentication URL or token is written
to application or proxy logs. Older shared hosts keep the password sign-in path. Test each
configured OAuth provider across success, cancellation and error.

## Release checks

- Exercise `/motion`, `/motion/`, a direct application URL if applicable, and the production asset
  URLs. Verify that unknown assets return `404`. If there is an API, check that its requests reach
  the intended backend and receive API responses. Open an unlisted and a published task as a
  guest, and verify that withdrawing the published task hides it from search while its link
  still opens the same snapshot.
- Verify the existing root behavior, an existing stereometry share link and `/api/health`.
- With one account, save a draft in each app and reopen both. Check the return from sign-in and
  recovery for each subject, along with links that were issued before motion launched.
- Check both apps in a fresh browser profile and in one with stereometry already installed. Verify
  stereometry's offline behavior and give an offline visit to `/motion/` the expected outcome for
  motion without redirecting it to stereometry.
