#!/bin/bash
# Install this script as rollback.sh alongside the first release's saved files.
set -euo pipefail
case "${1:-}" in --check|--apply) ;; *) echo "Usage: $0 --check|--apply" >&2; exit 2;; esac
release=$(cd "$(dirname "$0")" && pwd)
cd /opt/mathplatform
exec 9>"$release/deploy.lock"
flock -n 9
# A later co-host edit must be merged deliberately with the previous configuration.
cmp --silent Caddyfile "$release/Caddyfile.candidate"
sha256sum --check --status "$release/Caddyfile.candidate.sha256"
sha256sum --check --status "$release/rollback-files.sha256"
docker compose exec -T caddy caddy validate --config - --adapter caddyfile < "$release/Caddyfile.before" >/dev/null
active=$(docker compose exec -T caddy sha256sum /srv/sw.js | cut -d' ' -f1)
current=$(sha256sum "$release/stereometry-sw.js" | cut -d' ' -f1)
test "$active" = "$current"
if [[ "$1" = --check ]]; then
    echo "Rollback inputs match the active first deployment."
    exit 0
fi
# The file is bind-mounted; keep its inode for Caddy reload.
cat "$release/Caddyfile.before" > Caddyfile
if ! docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
    cat "$release/Caddyfile.candidate" > Caddyfile
    docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
    exit 1
fi
image=$(docker inspect --format '{{.Image}}' mathplatform-caddy-1)
docker run --rm --network none -v mathplatform_static:/srv -v "$release:/release:ro" --entrypoint sh "$image" -ec '
    dst=$(mktemp /srv/.rollback-worker-XXXXXX)
    cp /release/stereometry-sw.before "$dst"
    chmod 644 "$dst"
    mv -f "$dst" /srv/sw.js
'
echo "Restored original routes and worker. Motion storage and private services are retained."
