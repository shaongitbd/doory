# Railway

Doory runs on [Railway](https://railway.com) as two services: **Doory** (one container with nginx, the API, the
real-time server and, when enabled, the MCP server) and **Postgres** (Railway's database). The one-container image is
[`deploy/railway/Dockerfile`](../../deploy/railway/Dockerfile): Railway attaches a volume to a single service, so the
parts that `docker-compose.yml` runs separately share it here by running together.

## Deploy from the template

1. Open the Doory template on Railway and deploy it.
2. Fill in `DJANGO_SUPERUSER_EMAIL`: the email of your admin account. Its password is generated; after the deploy,
   read it from `DJANGO_SUPERUSER_PASSWORD` in the Doory service's variables.
3. Wait for the first start, about four minutes: it creates the database tables and downloads the fonts, element
   packs, audio library, background-removal model and starter templates into the volume (about 250 MB).
4. Open the service's domain and sign in. The admin site is at `/admin/`.

## What the template sets

| Variable | Value | Why |
|----------|-------|-----|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | The Postgres service |
| `DJANGO_SECRET_KEY` | `${{secret(64)}}` | Generated once at deploy |
| `SITE_URL` | `https://${{RAILWAY_PUBLIC_DOMAIN}}` | The service's domain |
| `DJANGO_ALLOWED_HOSTS` | `${{RAILWAY_PUBLIC_DOMAIN}},healthcheck.railway.app` | The domain, and Railway's health check |
| `PORT` | `8080` | nginx in the container |
| `RAILWAY_DOCKERFILE_PATH` | `deploy/railway/Dockerfile` | The one-container image |
| `RAILWAY_HEALTHCHECK_TIMEOUT_SEC` | `900` | The first start downloads the content before the API answers |
| `DOORY_SYNC_FONTS`, `DOORY_SYNC_ELEMENTS`, `DOORY_SYNC_AUDIO`, `DOORY_SYNC_MODELS`, `DOORY_SEED_TEMPLATES` | `true` | The starter content, see [content.md](content.md) |
| `DJANGO_SUPERUSER_EMAIL`, `DJANGO_SUPERUSER_PASSWORD` | yours, generated | The first admin account, created when the API starts |

The volume is mounted at `/app/media` and the health check is `/api/v1/health/`. Every other setting in
[configuration.md](configuration.md) (email, Google sign-in, stock photos, server-side export, MCP...) is a variable
on the Doory service; add it there and redeploy.

## Notes

- **Custom domain:** after adding it in the service's settings, set `SITE_URL` to `https://` and the domain, and put
  the domain in `DJANGO_ALLOWED_HOSTS` (keep `healthcheck.railway.app`).
- **Version:** the image is built from the published release images. To run another release, set the variable
  `DOORY_VERSION` (for example `0.4.2`) on the Doory service and redeploy.
- **One replica:** the volume belongs to one container, and live editing runs one worker. That is enough for a team;
  for more, see [realtime.md](realtime.md).
- **Shared cache:** the image sets `CACHE_URL=dbcache://doory_cache`, so its servers share one cache in the database.
  Set `CACHE_URL` on the service only to use another one, such as Redis ([configuration.md](configuration.md)).
- **MCP server:** set `MCP_ENABLED=true`; it is then served at `/mcp` like in the Docker setup ([mcp.md](mcp.md)).
- **Private instance:** set `SIGNUP_ENABLED=false` and `GUEST_ACCESS_ENABLED=false` so people sign in before they see
  anything and only admins add accounts ([configuration.md](configuration.md#who-may-use-the-site)).
- **Video clips:** Railway builds the image on your account and installs ffmpeg in it, so video uploads and stock
  videos work. The published image below has no ffmpeg, like the published backend image.
- **Ready-made image:** from 0.4.0 the same one-container image is published as `ghcr.io/shaongitbd/doory`, for
  hosts that run a single published image.
- **Client addresses:** the image trusts Railway's proxy range (`100.64.0.0/10`) for `X-Forwarded-For`, so rate limits
  apply to each visitor rather than to Railway's proxy.

## Without the template

Create a project with a PostgreSQL database and a service from this repository, then on the service: set the
variables above (with a secret key of your own), add a volume at `/app/media`, set the health check path to
`/api/v1/health/` and generate a domain for port 8080.
