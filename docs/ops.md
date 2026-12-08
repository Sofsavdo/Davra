# Operations runbook (TZ 7.6, 9.5, M11.3)

## Monitoring

- **Health:** `GET /api/v1/health` (liveness), `GET /api/v1/health/ready` (database + Redis, 503 when one is down). Point the platform health check at `ready`.
- **Metrics:** set `METRICS_TOKEN` (16+ chars) on the API service; Prometheus scrapes `GET /api/v1/metrics` with `Authorization: Bearer <token>`.
  Series: `davra_http_requests_total{method,status}`, `davra_http_request_duration_seconds` (histogram), `davra_queue_jobs{queue,state}`, process memory and uptime.
- **Suggested alerts**
  - `rate(davra_http_requests_total{status="5xx"}[5m]) / rate(davra_http_requests_total[5m]) > 0.02` for 5 min
  - histogram p95 `davra_http_request_duration_seconds` above 0.3 s for 10 min (TZ 9.5)
  - `davra_queue_jobs{state="failed"}` growing, or `{queue="notifications",state="waiting"}` above 50 000 for 15 min
  - `/health/ready` failing for 2 min
- **Dead letters:** BullMQ keeps failed jobs (`removeOnFail: 5000`); the `failed` gauge is the dead-letter count. Inspect with the Railway Redis shell or Bull Board in staging.
- **Errors (Sentry):** set `SENTRY_DSN` on the API and worker services and `NEXT_PUBLIC_SENTRY_DSN` on the web service (the latter is baked in at build time, so set it before the build). `SENTRY_RELEASE` is optional (the git SHA). Only 5xx errors, failed queue jobs and unhandled worker rejections are sent; cookies, headers, bodies, query strings and user data are stripped (`common/monitoring.ts`, `instrumentation*.ts`). Create a Sentry alert rule "new issue" to your Telegram or e-mail.
- **Product analytics (PostHog):** set `POSTHOG_API_KEY` (and `POSTHOG_HOST` for the EU cloud). Events are forwarded by the server with an opaque user id only.
- **Admin alerts:** the admin panel's "Ogohlantirishlar" page lists everything that needs a person; set `ALERTS_WEBHOOK_URL` to also push new alerts to a chat.

## Backups and restore (needs the hosting account; not testable from code)

1. Enable the PostgreSQL service's automated backups on Railway (daily) and, if the plan allows, point-in-time recovery with a 7-day window (TZ 7.6).
2. Keep Redis non-critical: it holds queues and caches only. Journals, vouchers and finance live in PostgreSQL.
3. **Restore drill (monthly, on staging):** restore the latest backup into a new database, run `pnpm --filter @davra/api db:deploy`, start the API against it,
   open `/api/v1/health/ready`, check that `xp_transactions`, `voucher` and finance rows exist and that the append-only triggers are still present
   (`SELECT tgname FROM pg_trigger WHERE tgname LIKE '%append_only%'`). Write the result and the time it took in `docs/progress.md`.
4. Journals are append-only by trigger; a restore must never be done by replaying edits to them.

## Releases

- `main` deploys to Railway; the pre-deploy command applies migrations (`db:deploy`). A migration must be backward compatible with the previous build for one deploy.
- Partitions: the worker job `analytics-partitions` creates the next 3 months of `analytics_events` and `share_events` every night. If it fails, rows land in the `_default` partition and the next month's partition cannot be created until they are moved.

## Files (uploads)

Creative images and sponsor contracts are written to `UPLOAD_DIR` (default `./uploads`). **Mount a persistent volume there on Railway** (and include it in backups), otherwise files vanish at every deploy. Creative images are served publicly at `/api/v1/uploads/<id>` with a one-year cache; contracts only through the signed-in admin or cabinet.

## Database pool and load

Each API and worker process opens `DATABASE_POOL_MAX` connections (default 20). Keep (processes x pool) below the PostgreSQL connection limit. A k6 run found that a pool smaller than the number of concurrent transactions made game completions time out; settings are now read before transactions, but do not set the pool below 10. Load scripts and how to run them: `infra/load/README.md`. Run `smoke.k6.js` after every deploy.
