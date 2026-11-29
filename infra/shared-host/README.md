# Motion on the shared host

The existing public Caddy owns TLS and the root, Stereometry and account routes. It sends
Motion static requests to a second, private Caddy on port 8080, and Motion API requests
directly to the private account service on port 3000. Both use the existing Compose
network. Only the public Caddy publishes host ports.

## Prepare the release

Build from the chosen stable revision in a clean checkout with `npm ci` and
`VITE_MOTION_CLOUD=true npm run build`. Build the
[account service](../account-api.md) from compatible Motion and Stereometry revisions.
On the host, keep the existing application in `/opt/mathplatform`; Motion files live under
`/opt/mathplatform/motion`. Copy the complete build to `motion/releases/<release>/web/`.
Verify its transfer checksum and save the source revision and build settings beside it.
Keep secret files readable only by the deploy account, outside the static directory.

Install `Caddyfile.web`, `compose.yml` and `publish-web.py` in the Motion directory.
Tag the tested, locally installed Caddy image by its image ID and set `MOTION_WEB_IMAGE`
to that immutable local tag in `release.env`. The web container runs as an unprivileged user.
From this directory run the publisher. Staging checks the worker, manifest, HTML and
assets. Hashed assets remain available across updates; the shell switches in one rename.

```sh
python3 publish-web.py "$release"
readlink builds/current
python3 publish-web.py --activate "$release"
docker compose --env-file release.env -f compose.yml up -d --no-deps motion-web
```

On first installation, `builds/current` is absent until activation. On a subsequent
release, record the previous link before switching. Release IDs are immutable. Both
containers read their application files from read-only mounts. Keep old releases and
their assets until active tabs, compatible API readers and the rollback window permit
removal. For code that changes private formats, verify API compatibility before exposing
the new shell.

## Connect and verify

Back up the live Caddyfile and Stereometry worker. Verify the shared host's encrypted
PostgreSQL backup before provisioning the [separate storage role and API](../account-api.md).
Start only the Motion service with the documented Compose overlay. Verify
`/motion/api/health`, `/motion/api/capabilities`, `/motion/api/taskbook` and an anonymous
`/motion/api/draft` inside the private network. The first three return 200 and the
private draft returns 401.

Insert `host-routes.caddy` inside the existing public site before its fallback. Merge
`host-logs.caddy` into the global options. The latter redacts Motion request URLs and
referrers in error logs. Keep access logging off for Motion, or apply equivalent
redaction at every configured sink. Validate the candidate with the deployed Caddy image.
Test it on the private network. An unavailable test upstream should return 502 without
recording a synthetic copy token in either the path or referrer. Verify that a slashless
Motion URL preserves its query when redirected. Unknown assets and unknown API paths
return 404.

The shared Stereometry worker must limit fetch interception and cache deletion to its
own entries. The compatible worker is in Stereometry commit
`dd86261c36c2498024de8363fffc92715c147a03`. Compare the deployed worker to its real
source before updating and preserve later Stereometry changes. When upgrading the
original worker, atomically replace only `sw.js` inside its static volume and keep the
backup outside the web root. Future Stereometry releases must include the compatible
worker. Write the validated Caddy configuration into the existing bind-mounted
Caddyfile and reload with `docker compose exec -T caddy caddy reload --config
/etc/caddy/Caddyfile --adapter caddyfile` from the shared directory.

Check [the shared-host release cases](../README.md#release-checks) externally. Compare
each public file with the build. In a fresh browser and a profile with the old root worker,
open Motion online and wait for its own controller. Disconnect, open a new tab directly
to a named lesson and reload with the HTTP cache disabled. Reopen a named device save
and check an action needing the calculation worker. Account and public copy reads
require a connection. Verify that the previously installed Stereometry still opens
offline, including from the root.

## Roll back

For routine release rollback, run `python3 publish-web.py --activate "$previous"` from
the Motion directory. Roll back the API only to a reader that supports all saved data.
Preserve the database, schema, role and session service.

For the first installation, store the original `Caddyfile.before` and
`stereometry-sw.before`, the deployed `Caddyfile.candidate` and `stereometry-sw.js`
with the release. Record `sha256sum "$release_dir/Caddyfile.candidate"` in
`Caddyfile.candidate.sha256` and both absolute backup paths and their checksums in
`rollback-files.sha256`. Install `rollback-first-install.sh` there as `rollback.sh`.
Run `bash "$release_dir/rollback.sh" --check` after rollout. For a confirmed rollback,
`--apply` restores the previous routes and worker. The script checks for later
configuration or worker changes before writing. Recheck the original root redirect,
Stereometry, shared health, HTTP-to-HTTPS redirect and the Motion path after rollback.
