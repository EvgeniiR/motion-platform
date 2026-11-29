# Production account API

Run Motion as a private Fastify service on the existing Math Platform Compose network.
Caddy owns the public origin and sends `/motion/api` to this service. The existing API
continues to own `/api/auth/` and the shared session cookie. The Motion service uses the
shared session verifier and PostgreSQL adapter, with a separate pool of at most three
connections. It mounts the Motion plugin and its health endpoint. The plugin manages its
own schema and migration journal.

## Build and stage

Check out the reviewed Motion release and a compatible `3d-platform` revision. Build with
Node 24 and the installed Motion dependencies. The shared checkout containing the validated
adapter sources is `dd86261c36c2498024de8363fffc92715c147a03`. The target image must provide
Node 24, Fastify 5.11.3, `@fastify/cookie` 11.1.2 and `pg` 8.23.0, the combinations verified
with that checkout and the existing host.

```sh
node infra/build-motion-api.mjs /path/to/3d-platform dist-api
```

Stage `dist-api/motion-api.mjs` in the host's versioned Motion release directory and make it
readable by the image's unprivileged Node user. Compare its SHA-256 before starting the
service. Keep it paired with the browser build from the same Motion checkout. The browser
build uses `VITE_MOTION_CLOUD=true`. The demo scripts use local fixtures and embedded
PostgreSQL for development.

Use a local immutable tag for the compatible API image already on the host. Keep the
existing `docker-compose.yml` and install [the Motion overlay](compose.motion.yml) next to it.
The sidecar uses the existing default network and publishes no port.

## Provision the storage role

Take a verified database backup through the shared host's backup workflow. A database
administrator runs the following once in the existing `platform` database and sets the
new role's password interactively.

```sql
CREATE ROLE mathplatform_motion LOGIN;
GRANT CONNECT ON DATABASE platform TO mathplatform_motion;
GRANT USAGE ON SCHEMA public TO mathplatform_motion;
CREATE SCHEMA motion AUTHORIZATION mathplatform_motion;
GRANT REFERENCES (id) ON public.users TO mathplatform_motion;
GRANT SELECT (token_hash, user_id, expires_at), UPDATE (expires_at)
  ON public.sessions TO mathplatform_motion;
GRANT DELETE ON public.sessions TO mathplatform_motion;
```

Use the PostgreSQL client command `\password mathplatform_motion` to set the password.
The role owns the Motion schema and can read the account IDs through the shared session
lookup, extend a session's expiration, and revoke a session on scoped sign-out. The
foreign key keeps Motion data linked to its account. The role needs no database-wide
`CREATE`. When a Motion schema already exists, keep its data and migrate its ownership
through the administrator before switching roles.

Store `MOTION_DATABASE_URL`, `MOTION_API_BUNDLE` and `MOTION_API_IMAGE` in a separate
owner-only `.env.motion` on the host. The URL connects the new role to the existing
Compose `postgres` service and uses URL-escaped credentials. Use the absolute
`motion-api.mjs` path and the pinned image tag. Keep `PUBLIC_ORIGIN` in the shared
environment, without a trailing slash. Do not print the interpolated Compose
configuration. The Motion service receives only its own database URL and public origin.

## Route and verify

From the existing host deployment directory, start only the Motion service. Wait for its
database health check and read its capabilities within the private network before
reloading Caddy.

```sh
docker compose --env-file .env --env-file .env.motion \
  -f docker-compose.yml -f compose.motion.yml up -d --no-deps --wait motion-api
docker compose --env-file .env --env-file .env.motion \
  -f docker-compose.yml -f compose.motion.yml exec -T motion-api \
  wget -qO- http://127.0.0.1:3000/motion/api/capabilities
```

In the shared Caddy site, add the API route alongside the Motion static routes. Preserve
the prefix when forwarding it.

```caddyfile
@motionApi path /motion/api /motion/api/*
handle @motionApi {
    reverse_proxy motion-api:3000
}
```

The API suppresses automatic request logging. Keep Caddy access logging off for Motion
entry and API URLs. If Caddy uses access logs, skip those paths. At the runtime log sink,
delete request URIs and referrers from Caddy's proxy error records. In a staged
configuration with an unavailable upstream, send a synthetic token in the request path
and query and confirm the value is absent from logs. Serve the page with `Referrer-Policy: no-referrer`.

Check `/motion/api/health`, `/motion/api/capabilities`, `/motion/api/taskbook` and an
anonymous `/motion/api/draft` request. Check the original root redirect, Stereometry,
its known share link and `/api/health`. Use a designated production test account only
for authorized write checks. Separate local checks can exercise save, sharing, and
withdrawal against disposable data. Anonymous production checks use read-only requests.

The browser discovers registration, password recovery, OAuth and password changes from
`/api/auth/capabilities`. A legacy host without that endpoint supports a previously
verified shared session and the existing email/password sign-in. Leave
`VITE_MOTION_AUTH_PROVIDERS` empty on that host. Enabling Motion-specific email and
provider returns requires a compatible release of the shared auth API, configured
delivery or providers, and tests for both subjects.

For initial rollback, restore the previous Caddy routes and stop only the Motion
service. For later rollbacks, restore the prior compatible Motion bundle and Caddy
configuration. Keep the schema, role and database volume so previously saved lessons
and links can be reopened. Keep a reader compatible with every document and snapshot
version already in use.
