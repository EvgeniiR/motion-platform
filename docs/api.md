# Motion account storage API

The shared Math Platform server owns sign-in and session cookies. Motion owns one cloud draft
per account and a library of named lesson documents in the `motion` PostgreSQL schema.
The browser can discover the private library with `GET /motion/api/capabilities`, which
returns `200 {"privateLibrary":true}`. A host providing scoped logout includes
`"scopedLogout":true` in this response. Private endpoints require a session and
`X-Expected-Account` with the `uid` from the shared `GET /api/auth/me` response. All Motion
responses on these routes use `Cache-Control: private, no-store`.

The browser sends `Accept-Language: ru` or `Accept-Language: en` on both Motion and shared
account requests. Errors handled by the Motion plugin report the selected language in
`Content-Language`.
An omitted or unsupported preference retains the original English Motion messages. Error
codes, status codes and document fields are independent of request language.

## Shared account lifecycle

When hosted together, discover the following shared capabilities with
`GET /api/auth/capabilities`. Only show the new email forms when `emailReturnSubjects`
includes `motion` and `authAccountResponse` is true. `providers` lists the enabled
Google or Yandex providers. `passwordAccountScope` enables account-scoped password changes.
Older shared hosts can still sign users in with email and password.

| Method | Shared path | Request body |
| --- | --- | --- |
| POST | `/api/auth/login` | `{email,password}` |
| POST | `/api/auth/register` | `{email,password,subject:"motion"}` |
| POST | `/api/auth/send-link` | `{email,subject:"motion"}` |
| POST | `/api/auth/confirm` | `{token}` |
| POST | `/api/auth/reset` | `{token,password}` |
| POST | `/api/auth/password` | `{current,next}`, and `X-Expected-Account` |

The shared server owns password rules, one-time link lifetimes, browser binding and session
rotation. Include `current` when `/api/auth/me` reports `hasPassword:true`. A mismatched
scope rejects a password change with `409 account-mismatch`. Registration and recovery
requests return neutral `204` responses. The mail lands at `/motion/#confirm=…` or
`/motion/#reset=…`. A shared host that supports English mail places `?lang=en` before the
fragment. The browser removes the one-time fragment while keeping the language query. In English,
provider sign-in passes `/motion/?lang=en` as the return path. For
`409 confirm-elsewhere` use the same token to set a password through `/reset`. For
`400 reset-token` the teacher needs a new link.

Successful sign-in, email completion and password changes return `204` and, when advertised,
`X-Auth-Account`. Match this identity against a fresh `GET /api/auth/me` response before
continuing to a private area. A retry of that session check does not repeat a one-time link
submission. The authenticated account response omits session tokens.

## Usage analytics

The hosted client sends a best-effort `POST /api/telemetry/motion` to the shared Stereometry API
with credentials omitted. The body is `{"event":"application-opened","browserId":"<uuid>"}`.
The optional browser UUID is generated on the device for Motion analytics. The fixed event codes
are `application-opened`, `scene-edited`, `solution-prepared`, `share-created`, and
`playback-started`. The shared API checks origin and returns `204` on acceptance.
See `3d-platform/docs/backend-api.md` for retention and the private report contract.

## Draft and named lessons

Paths below are relative to `/motion/api`.

| Method | Path | Success |
| --- | --- | --- |
| GET | `/draft` | Current cloud draft |
| PUT | `/draft` | Created or replaced draft |
| GET | `/lessons?after=<id>` | Page of named lesson metadata |
| GET | `/lessons/<id>` | Named lesson |
| PUT | `/lessons/<id>` | Created or updated named lesson |
| DELETE | `/lessons/<id>` | Deletion receipt |

Each operation returns `200` on success. A draft or lesson response includes
`{"revision":1,"updatedAt":"2026-11-28T18:00:00.000Z","document":{…}}` and
`ETag: "1"`. A deletion receipt includes the revision and timestamp of the deletion.
Clients generate lowercase UUIDs for new named lessons using `crypto.randomUUID()`.
The draft has its own address. Saving a named lesson does not update the draft.

The lesson list returns `{"lessons":[{"id":…,"title":…,"revision":…,"updatedAt":…}],"nextCursor":…}`.
It contains up to 100 live lessons in ascending ID order. Omit `after` for the first page,
and continue with `nextCursor` until it is `null`. Clients may sort the collected metadata by
`updatedAt` for display.

A PUT body is JSON with the shape `{"document":{…}}` and a request limit of 1 MiB. The
device library and cloud use the same versioned document decoder, including the notebook
and authored statement. Version 3 documents require a structured statement and version 1–2
documents retain their original plain wording. Version 4 is required when the lesson has event
facts or the authored statement has references to them. It supports a generated statement, plain
authored wording, or linked nodes. An event-fact reference can point to a deleted fact so the
teacher can repair it. Version 5 is required for graph givens, independent work comparisons,
their typed references, or notebook bookmarks scoped to a work run. Version 6 adds authored
graph references that store the first stage after the group (`untilStageId`). Version 7 carries
a private `classVariants` set. It stores the authored basis, print settings, 2–40 requested
cards, up to that many rows of exact numerical changes, and up to 200 excluded rows. Each
retained row records its generated or teacher origin. A numerical map contains up to 64
changed sources and occupies up to 2 KiB of compact UTF-8 JSON. Version 8 supports an
`averageSpeed` question with `actorId`, `fromMinutes`, and either `toMinutes` or `toStageId`. Version selection
uses the earliest compatible version. PostgreSQL stores the validated document in JSONB.

- Send `If-None-Match: *` to create a draft or named lesson.
- Send `If-Match: "<revision>"` to update or delete a live record.
- A retry of the same PUT against the immediately preceding revision returns the same
  result while that change is current. The same DELETE can be retried after a successful
  deletion. A deleted ID stays reserved with an empty payload so a delayed create cannot
  resurrect the lesson. A later operation using a stale revision receives `409`.
- For `409 conflict`, the response includes `current` with `revision`, `updatedAt` and
  `deleted`, or `null` if the account has no record for that address. Fetch the current
  document to compare versions. Keep the attempted write on the device until the user
  chooses the next action.

Motion errors use `{"error":{"code":…,"message":…}}`. Clients can localize by `code`.

| Status | Code | Condition |
| --- | --- | --- |
| 400 | `invalid-document` | The lesson document did not pass validation or JSONB encoding |
| 400 | `invalid-lesson-id` | The address or cursor is not a lowercase UUID |
| 400 | `invalid-precondition` | Supplied precondition headers are invalid |
| 401 | `unauthenticated` | The shared session is missing or expired |
| 403 | `forbidden-origin` | The mutation does not come from the configured origin |
| 404 | `not-found` | There is no live draft or lesson at that address for the account |
| 409 | `account-mismatch` | The cookie belongs to another account than the tab expects |
| 409 | `conflict` | Another revision or a deletion is already present |
| 413 | `body-too-large` | The request exceeds the PUT body limit |
| 428 | `account-scope-required` | The tab did not send `X-Expected-Account` |
| 428 | `missing-precondition` | The mutation did not include a revision precondition |

The shared host formats authentication, JSON parser and infrastructure errors.

## Scoped logout

When the capability advertises `scopedLogout`, send `POST /motion/api/logout` with
`X-Expected-Account`. A successful request returns `204` and revokes the cookie's shared
server session. Motion verifies the account on that same request. An account mismatch
returns `409 account-mismatch` and preserves the current session. The route filters the shared
session cookie from its response so a delayed logout response preserves a more recent
sign-in in another tab. An old revoked cookie is inert until a new sign-in replaces it
or it expires.

## Share copies and taskbook publications

The capabilities response includes `"snapshots":true` and `"taskbook":true` when the
publishing routes are available. Paths below are relative to `/motion/api`.

| Method | Path | Access | Success |
| --- | --- | --- | --- |
| POST | `/shares` | Same-origin account | Create an unlisted share |
| POST | `/publications` | Same-origin account | Publish to the public taskbook |
| GET | `/shares/<token>` | Guest | Read an active share |
| GET | `/publications/<token>` | Guest | Read the original publication |
| GET | `/taskbook?q=<text>&after=<token>` | Guest | Public taskbook metadata |
| GET | `/my-snapshots?after=<token>` | Account | Owner's snapshot metadata |
| DELETE | `/shares/<token>` | Same-origin owner | Revoke the share link |
| DELETE | `/publications/<token>` | Same-origin owner | Unlist the publication from the taskbook |

POST accepts `{"requestId":…,"snapshot":…}` and returns `200 {"token":…,"createdAt":…,"active":true}`.
Generate a lowercase UUID for `requestId` once per deliberate creation, then reuse it to
retry the same request after an uncertain response. The server generates an opaque
32-character base64url token. Within one account, replay of the same kind, content and
byline returns the original token and publication time, with its current `active` flag. Reuse of the ID with different data returns
`409 request-id-conflict`.

A publication may include `"byline":…` with a public name explicitly entered by the
sender. Its trimmed length is 1–100 characters. The account's email, profile, and private
lesson identifiers stay outside the publication. Task titles can contain up to 160 characters. The shared snapshot codec defines the
reviewed wire content. It rejects extra fields, validates author-selected illustration
values, and accepts notebook material only when selected for the copy. Public snapshot version 1
supports plain authored text, and version 2 requires typed statement nodes. Version 3 is
required for event facts or their statement references. It supports the same statement modes as
private document version 4, which is the version of a saved recipient copy. Public version 4
carries graph givens, independent work comparisons, or their typed references. Its recipient copy
uses private version 5. Public version 5 carries a grouped authored graph reference, route
artwork, or both. Route artwork uses `actor.vessel` and `landmark.appearance`. Public version 6 carries average-speed questions, explicit stock-target answer units, and the neutral route marker glyph. The recipient
copy uses the private version required by the teaching content. The
private variant set and its answer key stay outside snapshots and recipient copies. Public
notebook material excludes private time and work-run bookmarks, structured observation anchors,
and pupil prediction steps. Selected authored steps retain their public text and attachments.
The request limit is 1 MiB.

Private version 11 and public version 8 preserve grammatical forms on linked statement nodes.
Private version 14 and public version 11 support `scene.period: "day"` on work and tank
scenes, `question.answerUnit: "d"` on stock targets, and `unit: "d"` on work comparison facts.
Stored scene times, stage starts and notebook bookmarks are measured in minutes. Version 14
also supports `classVariants.instruction`, an optional authored string of up to 8,192 UTF-16
code units, and `prediction.timeUnit: "d"` for private graph predictions whose horizontal
coordinates are in days. Public projection excludes both private features before choosing a version.

Private version 13 and public version 10 preserve the optional `scene.finiteWork: true` flag.
It applies to shared staged work. The scene extent is the order size, the initial amount is within
that size, and all commanded production rates are nonnegative. Work stops at the first completion,
even when the playback duration continues. A work scene without this flag keeps its existing semantics.

Private version 12 and public version 9 preserve the `speedProfile` question and its graph participant ID.
The reference still points to the same scene field.

Private lesson version 10 carries structured observation anchors and pupil predictions.
A prediction is a notebook graph with a `prediction` record. Its `quantity` identifies the
measurement kind and, where applicable, the actor. The `bounds` record stores exact strings
for `xMax`, `yMin` and `yMax`. The notebook graph stores the learner's points and axis labels.
The proved comparison is session state and is absent from saved documents.
Public snapshot version selection happens on the projected notebook.

Private lesson version 9 and public snapshot version 7 carry independent accumulation experiments,
per-actor river currents, named route trials, coordinate-only encounter answers, repeated road
routes, whole-number parameter domains and their statement references, and authored equality
captions. Writers select this version when any of those features is present. Readers require
the matching version for those fields and preserve the original format of older records.
With `scene.independentStocks` enabled, observations and questions use each participant's
local quantity.

Guest readers return `200 {"token":…,"snapshot":…,"createdAt":…,"byline":…}` and use
`null` when no byline was provided. An unavailable share or unknown token returns
`404 not-found`. An unlisted publication remains readable at its original address with the
same snapshot. A copy opened into a device document has its own local identity.

A taskbook page contains `{"tasks":[{"token":…,"title":…,"createdAt":…,"byline":…}],"nextCursor":…}`.
The optional `q` filters listed publication titles by a case-insensitive substring,
with a maximum of 200 characters. Lesson drafts, named private lessons, unlisted
publications and share links are outside the taskbook. The authenticated owner list returns
`{"snapshots":[{"kind":…,"token":…,"title":…,"createdAt":…,"byline":…,"active":…}],"nextCursor":…}`.
`kind` is `share` or `publication`. An inactive share is revoked, and an inactive
publication is unlisted. Both lists contain up to 50 records in token order. Omit
`after` for the first page and use the returned cursor until it is `null`.

DELETE returns `204` for an owner operation or its retry. A missing resource or resource
owned by another account returns `404 not-found`. Revocation closes a share link for
subsequent guest requests. Unlisting removes a publication from taskbook searches and
pages. Retrying a creation after either operation returns the same ID and publication time
with `active: false`.

PostgreSQL keeps snapshots independent of later edits and deletions in the source library.
Deleting a shared account also deletes its snapshot records. Copies already opened on a
recipient's device are independent of the server records.

Requests with invalid bodies or parameters return a `400` error with one of
`invalid-snapshot`, `invalid-request-id`, `invalid-byline`, `invalid-title`, `invalid-cursor`,
or `invalid-search`. Publishing retains the shared account, origin, and body-size checks.

Unlisted share addresses grant access to their holders. The API omits these addresses and
private-list cursors from request logs. Exclude share tokens, copy-page query strings,
and referrers from proxy access logs. Serve the Motion page with
`Referrer-Policy: no-referrer`.

## Mount on a local copy of the shared host

Use the shared Fastify application and a local PostgreSQL database. Both source checkouts
must be available to the host build. For sibling checkouts named `3d-platform` and
`motion-platform`, add these imports to the local host entry `3d-platform/server/index.ts`.

```ts
import { destroySession, requireStorageSession, SESSION_COOKIE } from './auth/session';
import { motionRoutes } from '../../motion-platform/server/index';
```

Register the plugin after the host's existing `await migrate(db)` and before `app.listen`.

```ts
await app.register(motionRoutes, {
  prefix: '/motion/api',
  db,
  publicOrigin: config.publicOrigin,
  requireStorageSession: (request) => requireStorageSession(db, request),
  logout: {
    cookieName: SESSION_COOKIE,
    destroySession: (request, reply) => destroySession(db, request, reply),
  },
});
```

The existing `createApp` installs cookie parsing, session refresh and shared error
handling before registration. The host database supplies `query`, `exec` and
`transaction`. Its `public.users(id)` table supplies the Motion owner foreign key.
Mounting applies Motion migrations under a transaction advisory lock. The database role
needs permission to create the `motion` schema and reference `public.users`. The host's
migration journal and stereometry tables remain under their existing ownership.

Set the host's `DATABASE_URL` to the local database and set `PUBLIC_ORIGIN` to the exact
browser-facing origin. In the host checkout run `npm run build:server`, then
`npm run start:server`. Its build bundles the Motion module and shared document decoder
from the source path above. Local password sign-in uses the existing host mail workflow.

Route `/api/auth/*` and `/motion/api/*` to that host on the same origin as the Motion
page. Keep the API paths intact. The Motion plugin verifies the configured origin for
writes at its own prefix, accepting a same-origin fetch-site header when an Origin header
is absent. This covers the Motion routes independently of the host's `/api` prefix check.
For a local Vite session on `http://127.0.0.1:4174`, run the host on loopback port 3000
with `PUBLIC_ORIGIN=http://127.0.0.1:4174` and use this Vite server proxy in a local config.

```ts
proxy: {
  '/api/auth': 'http://127.0.0.1:3000',
  '/motion/api': 'http://127.0.0.1:3000',
},
```

Start the Motion browser app with `VITE_MOTION_CLOUD=true npm run dev` to enable discovery.
The standalone project defaults to device storage. For release routing and browser
coexistence checks, see [deployment notes](../infra/README.md).

Run `npm run test:server` from Motion to exercise the Fastify routes and migrations with
embedded PostgreSQL.
