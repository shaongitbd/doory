# syntax=docker/dockerfile:1

# Doory in one container, for Railway (or any host that attaches a volume to a single service). It runs what
# docker-compose.yml splits into `api`, `realtime`, `web` and, when MCP_ENABLED=true, `mcp`: gunicorn on :8000,
# the real-time server on :8001, the MCP server on :8002 and nginx on :8080 in front of them, all sharing the media
# volume at /app/media. The database stays outside (Railway's PostgreSQL). Built from the published images, so a
# build is quick; set DOORY_VERSION to the release to run.
ARG DOORY_VERSION=0.4.2

FROM ghcr.io/shaongitbd/doory-frontend:${DOORY_VERSION} AS web

FROM ghcr.io/shaongitbd/doory-backend:${DOORY_VERSION}

USER root

# ffmpeg takes video clips (uploads and stock videos), which the published backend image leaves out. On by default, as
# for `docker compose up --build`: a build on your own account (Railway builds this file) installs it. The published
# ghcr.io/shaongitbd/doory image is built with INSTALL_FFMPEG=false, so it doesn't redistribute a GPL program
# (THIRD_PARTY.md).
ARG INSTALL_FFMPEG=true

# nginx serves the built app and proxies the three Python servers on localhost; tini reaps the Chromium children of
# the PDF and image exports; gosu drops from root to the doory user at start. The upgrade picks up the base image's
# security fixes since the release was built.
RUN apt-get update \
    && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends nginx tini gosu \
    && if [ "$INSTALL_FFMPEG" = "true" ]; then \
        apt-get install -y --no-install-recommends ffmpeg && ffmpeg -version >/dev/null && ffprobe -version >/dev/null; \
    fi \
    && rm -rf /var/lib/apt/lists/* /etc/nginx/sites-enabled/* /usr/share/nginx/html

COPY --from=web /usr/share/nginx/html /usr/share/nginx/html
COPY --from=web /etc/nginx/mime.types /etc/nginx/mime.types
COPY --from=web /etc/nginx/snippets/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=web /etc/nginx/templates/default.conf.template /etc/nginx/doory-site.conf

# The release's own site config, pointed at localhost instead of the compose network and at /app/media instead of
# the web container's read-only copy of the volume. Railway's edge proxies connect from 100.64.0.0/10, so that range
# is trusted too: nginx then takes the client address the edge put in X-Forwarded-For, and rate limiting sees each
# visitor instead of the proxy. The checks fail the build if a later release moves these lines.
RUN sed -i \
        -e '/^resolver /d' \
        -e 's#^set_real_ip_from 10.0.0.0/8;#set_real_ip_from 10.0.0.0/8;\nset_real_ip_from 100.64.0.0/10;#' \
        -e 's/server doory-api:8000 resolve;/server 127.0.0.1:8000;/' \
        -e 's/server doory-realtime:8001 resolve;/server 127.0.0.1:8001;/' \
        -e 's/server doory-mcp:8002 resolve;/server 127.0.0.1:8002;/' \
        -e 's#/srv/media/#/app/media/#g' \
        /etc/nginx/doory-site.conf \
    && ! grep -nE 'NGINX_RESOLVER|doory-(api|realtime|mcp):|/srv/media' /etc/nginx/doory-site.conf \
    && grep -q 'server 127.0.0.1:8000;' /etc/nginx/doory-site.conf \
    && grep -q 'server 127.0.0.1:8001;' /etc/nginx/doory-site.conf \
    && grep -q 'alias /app/media/;' /etc/nginx/doory-site.conf \
    && grep -q '^set_real_ip_from 100.64.0.0/10;' /etc/nginx/doory-site.conf

COPY --chmod=a+rX deploy/railway/nginx.conf /etc/nginx/doory.conf
COPY --chmod=a+rx deploy/railway/start.sh /app/railway-start.sh
# The check runs as root and creates nginx's temp folders (nginx makes them, not their parent); remove them so the
# doory user makes its own at start.
RUN mkdir -p /tmp/nginx && nginx -t -c /etc/nginx/doory.conf && rm -rf /tmp/nginx

# Two API workers keep the four servers within 1 GB of memory (Railway's trial limit). They and the other servers share
# one cache, in the database as in docker-compose.yml, so that rate limits and the sign-in lockout count across them.
ENV WEB_CONCURRENCY=2 \
    CACHE_URL=dbcache://doory_cache \
    VIDEO_ENABLED=${INSTALL_FFMPEG}
EXPOSE 8080
# Starts as root only to hand the volume (mounted root-owned) to the doory user, then drops to it.
ENTRYPOINT ["/usr/bin/tini", "--", "/app/railway-start.sh"]
CMD []
