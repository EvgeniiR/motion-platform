# Private lesson library in Motion

The default frontend build keeps its draft and named lessons on the current device. For a host
with shared Math Platform authentication and the Motion storage routes, build with
`VITE_MOTION_CLOUD=true npm run build`. Keep `/motion/api/` and `/api/auth/` on the same origin
as `/motion/`. The account panel in **Библиотека** → **Мои задачи** → **В аккаунте** connects after the
build receives `{"privateLibrary":true}` from `GET /motion/api/capabilities`. **Войти** or
**Аккаунт** in the workbench opens this same panel. See the
[deployment notes](../infra/README.md) for shared-host routing and release checks.

The account panel offers email and password sign-in with the same Math Platform account
used for stereometry. On a host advertising Motion email returns, it also offers account
creation and password recovery. Both forms show the address the teacher entered and allow
correction and retry. Their feedback is the same whether the address has an account. A new registration can be confirmed
in the browser that submitted it. Opening that letter in another browser asks the mailbox
owner to set a password before signing in. Expired and used links offer a new email.
Teachers can change their shared password in the signed-in account panel on a supporting host.

The account panel opens the intended account area after the shared session is verified.
Signing in or changing a password never sends or replaces the current lesson. When a teacher
opens an email link, Motion removes the token from the address bar and holds it in memory only
while it is needed. An independent browser opens the account library after authentication.

A supporting host lists the sign-in providers it has configured. Motion also accepts the legacy
build setting `VITE_MOTION_AUTH_PROVIDERS=google,yandex` on a host without discovery. Only
use this fallback after checking that the provider returns to Motion on success, cancellation
and error. Motion starts provider sign-in with `next=/motion/`.

The account panel opens a private library alongside device saves. A teacher can save the
current lesson as an account draft or named lesson, open an account version on the device,
explicitly replace a reviewed version, or delete a named account lesson. Opening an account lesson uses a device workspace for that verified account and leaves the
guest draft in place. Account-derived edits, device saves and automatic archives are available
locally once the same account is verified. To reopen a retained draft from a new tab, choose
**Открыть черновик аккаунта на этом устройстве** in the account library. To create a named version, choose **Сохранить**
and review the destination under **Куда сохранить**. The account destination shows the
verified email before the teacher confirms the save. The sign-in dialog shows the pending
version name. Both signing in and going back restore the name and the account destination in
the save dialog. The teacher can review that destination or choose a device copy or file.
Retrying a failed save of the same named version in the tab reuses its original request.

Every private data request includes the user ID verified by `GET /api/auth/me`. A write checks
the session again and the server binds the request to that account before doing any storage
work. The dialog hides account data while it rechecks the session after the browser regains
focus. Writes carry either the revision the teacher reviewed or a create-only condition.

A host with a scoped logout adapter advertises `scopedLogout: true` in the capability response.
Its sign-out control sends the verified account ID to `POST /motion/api/logout` so the host can
validate and end that session in the same request. **Общее устройство** is preselected and
asks the teacher to confirm deletion of account-derived copies in this browser. The dialog
allows downloading the current lesson before confirming. **Личное устройство** retains the
copies until the next verified sign-in. In both cases a guest sees the independent device draft.
Personal-device exit first preserves edits that have yet to reach device storage. A storage
failure keeps the lesson open for retry or download. Other open tabs hold unsaved account edits
in memory until the same account signs in or a shared-device exit clears its workspace. If the
session cannot be ended, the dialog
keeps the editor's work and offers a retry.

Older device data has no reliable account provenance. The shared-device exit offers an
explicit choice to remove the named active device draft, while retaining the existing
unclassified library and recovery backups. Downloaded files are managed by the browser.
Without the scoped adapter, the account panel offers to pause access in the current tab.
The shared Math Platform session stays open, and access can be resumed in the tab.

When a competing write wins, the account library preserves its newer version and keeps the attempted
document in the tab. The conflict panel lets the teacher inspect the latest account version,
save the attempted document as a separate account lesson or device copy, or dismiss the attempt. A failed connection similarly keeps the exact attempted operation and
can retry it with its original ID and revision. Pending actions survive leaving the account
panel for as long as the tab stays loaded, and remain available only while signed in to the
account that made the attempt.
