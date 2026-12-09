# Floo

Doory runs on [Floo](https://getfloo.com) as two services: **Doory** (one container with nginx, the API, the
real-time server and, when enabled, the MCP server) and **Postgres** (Floo's managed database). Floo runs
production web apps built and managed by an AI agent, with managed Postgres, sign-in, scheduled jobs, file
storage, secrets and logs, all managed through Floo's MCP server and API. The one-container image is the same
one used for Railway, [`deploy/railway/Dockerfile`](../../deploy/railway/Dockerfile): Floo attaches persistent
storage to a single service, so the parts that `docker-compose.yml` runs separately share it here by running
together. No separate `deploy/floo/` bundle is needed.

## Deploy with your agent

Floo apps are created and managed by your agent through the Floo MCP server
(`https://api.getfloo.com/mcp`, see [Floo's MCP guide](https://getfloo.com/docs/guides/mcp)). Connect your
agent to it, then ask it to:

1. Create a Floo app from this repository, built with `deploy/railway/Dockerfile`, serving port `8080`, with
   the health check path set to `/api/v1/health/`.
2. Add a managed Postgres database to the app and persistent storage mounted at `/app/media`.
3. Set the variables in the table below as the app's env/secrets, using the app's own Floo domain for
   `SITE_URL` and `DJANGO_ALLOWED_HOSTS`.
4. Deploy, then wait for the first start, about four minutes: it creates the database tables and downloads
   the fonts, element packs, audio library, background-removal model and starter templates into the storage
   volume (about 250 MB).
5. Open the app's domain and sign in. The admin site is at `/admin/`.

## What to set

| Variable | Value | Why |
|----------|-------|-----|
| `DATABASE_URL` | the connection URL of the app's Floo Postgres database | The database service |
| `DJANGO_SECRET_KEY` | a secret of your own (for example `openssl rand -base64 48`) | Django's secret key; store it as a Floo secret |
| `SITE_URL` | `https://` and the app's domain | The address people use |
| `DJANGO_ALLOWED_HOSTS` | the app's domain | The domain the API answers for |
| `PORT` | `8080` | nginx in the container |
| `DOORY_SYNC_FONTS`, `DOORY_SYNC_ELEMENTS`, `DOORY_SYNC_AUDIO`, `DOORY_SYNC_MODELS`, `DOORY_SEED_TEMPLATES` | `true` | The starter content, see [content.md](content.md) |
| `DJANGO_SUPERUSER_EMAIL`, `DJANGO_SUPERUSER_PASSWORD` | yours | The first admin account, created once the API answers |

Persistent storage is mounted at `/app/media` and the health check is `/api/v1/health/`. Every other setting
in [configuration.md](configuration.md) (email, Google sign-in, stock photos, server-side export, MCP...) is
an env variable on the Doory app; add it there and redeploy. Set `SITE_URL` and `DJANGO_ALLOWED_HOSTS`
explicitly: unlike on Railway, no platform domain variable fills them in for you.

## Notes

- **Custom domain:** after adding it to the app, set `SITE_URL` to `https://` and the domain, and put the
  domain in `DJANGO_ALLOWED_HOSTS`.
- **Version:** the image is built from the published release images. To run another release, set the
  variable `DOORY_VERSION` (for example `0.3.1`) on the app and redeploy.
- **One replica:** the storage belongs to one container, and live editing runs one worker. That is enough
  for a team; for more, see [realtime.md](realtime.md).
- **MCP server:** set `MCP_ENABLED=true`; it is then served at `/mcp` like in the Docker setup
  ([mcp.md](mcp.md)). This is Doory's own MCP server; it is separate from the Floo MCP server your agent
  uses to manage the deploy.
- **Private instance:** set `SIGNUP_ENABLED=false` and `GUEST_ACCESS_ENABLED=false` so people sign in
  before they see anything and only admins add accounts
  ([configuration.md](configuration.md#who-may-use-the-site)).
- **Scheduled tasks:** the maintenance commands in the [overview](README.md#scheduled-tasks)
  (`purge_trash`, `collab_maintenance`, and the optional hourly ones) can run as Floo scheduled jobs
  against the app instead of a host crontab.
- **Ready-made image:** from the release after 0.3.1, the same one-container image is published as
  `ghcr.io/shaongitbd/doory`, for hosts that run a single published image; Floo can run that image directly
  instead of building from the repository.
