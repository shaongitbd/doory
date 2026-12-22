#!/bin/bash
# Starts Doory in one container (deploy/railway/Dockerfile): the API, the real-time server, the MCP server when
# MCP_ENABLED=true, and nginx in front of them on :8080. When any of them stops, the others are stopped too and the
# container exits, so the platform restarts the whole set.
set -euo pipefail

# Railway mounts the volume owned by root: hand it to the doory user, then continue as that user.
if [ "$(id -u)" = "0" ]; then
    mkdir -p "${MEDIA_ROOT:-/app/media}" "${EXPORT_STORAGE_ROOT:-/app/exports}"
    chown doory:doory "${MEDIA_ROOT:-/app/media}" "${EXPORT_STORAGE_ROOT:-/app/exports}"
    # And the container's output: nginx opens /dev/stdout by name for its access log, which plain Docker otherwise
    # allows only root.
    chown --dereference doory "/proc/$$/fd/1" "/proc/$$/fd/2" 2>/dev/null || true
    exec gosu doory "$0" "$@"
fi

cd /app
mkdir -p /tmp/nginx

# The address people use. On Railway, RAILWAY_PUBLIC_DOMAIN is the service's generated or custom domain.
# healthcheck.railway.app is the Host header of Railway's deployment health check.
if [ -n "${RAILWAY_PUBLIC_DOMAIN:-}" ]; then
    export SITE_URL="${SITE_URL:-https://${RAILWAY_PUBLIC_DOMAIN}}"
    export DJANGO_ALLOWED_HOSTS="${DJANGO_ALLOWED_HOSTS:-${RAILWAY_PUBLIC_DOMAIN},healthcheck.railway.app,localhost}"
fi

pids=()

# The API; the entrypoint migrates the database and runs the first-run downloads (DOORY_SYNC_*) before it starts.
/app/docker-entrypoint.sh gunicorn doory.wsgi:application \
    --bind 127.0.0.1:8000 \
    --worker-class gthread --threads 4 \
    --timeout 120 --graceful-timeout 30 \
    --worker-tmp-dir /dev/shm \
    --access-logfile - &
pids+=($!)

# Live editing. One worker: more need Redis (REDIS_URL) to share the rooms.
/app/docker-entrypoint.sh uvicorn doory.asgi:application \
    --host 127.0.0.1 --port 8001 \
    --workers "${REALTIME_WORKERS:-1}" \
    --ws auto --ws-max-size 2097152 \
    --lifespan off --no-server-header --timeout-graceful-shutdown 20 &
pids+=($!)

if [ "${MCP_ENABLED:-false}" = "true" ]; then
    /app/docker-entrypoint.sh uvicorn doory.mcp_asgi:application \
        --host 127.0.0.1 --port 8002 \
        --workers "${MCP_WORKERS:-1}" \
        --no-server-header --timeout-graceful-shutdown 20 &
    pids+=($!)
fi

nginx -c /etc/nginx/doory.conf -g 'daemon off;' &
pids+=($!)

# The first admin account, from DJANGO_SUPERUSER_EMAIL and DJANGO_SUPERUSER_PASSWORD, once the API answers (after
# the migrations). Nothing happens when the account already exists. Backend images after 0.3.1 do this in their
# own entrypoint; this loop is for building on 0.3.1 and can go once DOORY_VERSION is past it.
if [ -n "${DJANGO_SUPERUSER_EMAIL:-}" ] && [ -n "${DJANGO_SUPERUSER_PASSWORD:-}" ]; then
    (
        for _ in $(seq 1 360); do
            if python /app/healthcheck.py; then
                if python manage.py createsuperuser --noinput >/dev/null 2>&1; then
                    echo "Created the admin account ${DJANGO_SUPERUSER_EMAIL}."
                fi
                exit 0
            fi
            sleep 5
        done
    ) &
fi

stopping=false
stop_all() {
    kill -TERM "${pids[@]}" 2>/dev/null || true
}
trap 'stopping=true; stop_all' TERM INT

status=0
wait -n "${pids[@]}" || status=$?
if [ "$stopping" = "false" ]; then
    echo "A Doory process stopped (status ${status}); stopping the others." >&2
    stop_all
fi
wait "${pids[@]}" 2>/dev/null || true
if [ "$stopping" = "true" ]; then
    exit 0
fi
exit "$(( status == 0 ? 1 : status ))"
