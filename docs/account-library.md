# Private lesson library in Motion

The default frontend build keeps its draft and named lessons on the current device. For a host
with shared Math Platform authentication and the Motion storage routes, build with
`VITE_MOTION_CLOUD=true npm run build`. Keep `/motion/api/` and `/api/auth/` on the same origin
as `/motion/`. The account panel in **Библиотека** → **Мои задачи** → **В аккаунте** connects after the
build receives `{"privateLibrary":true}` from `GET /motion/api/capabilities`. See the
[deployment notes](../infra/README.md) for shared-host routing and release checks.

The signed-out view offers the shared Math Platform email and password sign-in. A host can
expose a provider after verifying that its shared sign-in returns to Motion on success,
cancellation and error. Set `VITE_MOTION_AUTH_PROVIDERS=google,yandex` at build time for
the providers that pass those checks. Motion starts each provider with `next=/motion/`.
The current shared host returns provider cancellations and errors to stereometry. Account
registration, password recovery and provider management remain with the shared account service.

The account panel opens a private library alongside device saves. A teacher can save the
current lesson as an account draft or named lesson, open an account version on the device,
explicitly replace a reviewed version, or delete a named account lesson. Opening a lesson on the
device creates a device copy of the work already in the editor before switching the draft.
Automatic device saves use browser storage. Sent lessons include their authored notes and
statement, so the dialog requires an explicit action to send a lesson to the account.

Every private data request includes the user ID verified by `GET /api/auth/me`. A write checks
the session again and the server binds the request to that account before doing any storage
work. The dialog hides account data while it rechecks the session after the browser regains
focus. Writes carry either the revision the teacher reviewed or a create-only condition.

A host with a scoped logout adapter advertises `scopedLogout: true` in the capability response.
Its sign-out control sends the verified account ID to `POST /motion/api/logout` so the host can
validate and end that session in the same request. Without the adapter, the account panel offers
to pause access in the current tab. The shared Math Platform session stays open, and the user can
resume access in the tab or reload the page.

When a competing write wins, the account library preserves its newer version and keeps the attempted
document in the tab. The teacher can save this document as a separate account lesson or as a
named copy on the device. A failed connection similarly keeps the exact attempted operation and
can retry it with its original ID and revision. Pending actions survive leaving the account
panel for as long as the tab stays loaded, and remain available only while signed in to the
account that made the attempt.
