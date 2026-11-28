# Sharing and the public taskbook

A signed-in teacher can open **Библиотека** and choose **Мои публикации**. The two actions create immutable snapshots of the current lesson. The preview shows the statement and
any notebook content the author chose to include. Hidden parameters require deliberately
entered illustration values for this copy. They stay unknown to the solver. The review uses
those public values and leaves the teacher's current lesson intact.

**Создать ссылку на копию** creates an unlisted link. Only a recipient holding the link can open
its preview. The author can revoke the link.

**Опубликовать задачу** adds a snapshot to **Задачи учителей** under **Задачник**. That section
is browsable and searchable by guests. An optional byline is public. **Убрать из задачника** removes the snapshot from browsing and search while
its original link keeps opening the same snapshot.

Opening a snapshot link shows the statement, source and published byline where available.
The recipient can choose **Открыть копию** or return to their workspace. Opening a copy
creates a separate device document and saves the preceding draft to the device library.
Recipients can edit their copy without changing the author's materials or other recipients'
copies. A later removal or revocation has no effect on copies already saved on a device.
Deleting the author's account removes its server snapshots.

The author can include notebook text, formulas, tables, and graphs. Public notebook snapshots
omit playback anchors. The snapshot preserves authored wording. The teacher's variant set
and answer key stay in the teacher's workspace. The preview shows the wording and any
content intentionally included before sharing.

## Built-in lesson links

Use **Ссылка на готовый урок** in the ready-task preview to distribute an original catalog
problem. The same application opens `/motion/?lesson=<catalog-id>` as a handout, including when
account storage is unavailable. The preview leaves the current lesson in place. Choosing
**Открыть урок** preserves the superseded authored draft in **Мои задачи** before switching to the
built-in original.

## Local verification

Build the optional account features and run the browser publication lifecycle.

```sh
VITE_MOTION_CLOUD=true npm run build
MOTION_E2E_PUBLISHING=1 MOTION_E2E_PORT=4178 npm run test:e2e -- publication.spec.ts
```

The test serves the build and real Motion routes on a fresh loopback origin. PGlite supplies an
isolated PostgreSQL database and a fixture identity service supplies two accounts. It restarts
the service on the original origin and opens the same retained publication as a fresh guest.
