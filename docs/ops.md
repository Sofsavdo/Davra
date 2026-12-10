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

- `main` deploys to Railway; the pre-deploy command applies migrations (`db:deploy`). A migration must be backward compatible with the previous build for one deploy. Never drop or rename a column in the same release that stops using it: first release stops reading and writing it, the next release drops it (expand/contract). The `users.hero_gender` drop on 2026-12-09 broke Telegram sign-in for ~10 s while old pods were still running.
- **Deploy downtime (known):** the `api` service has a volume (`/data`, uploads), and a Railway volume can be mounted by one deployment at a time, so the old API stops before the new one starts: every deploy is about 20-35 s of 5xx even with the health check set. The web app hides it (sign-in, test and card pages retry), but a person who opens the app in that window sees a skeleton for a while. Batch merges, and do not test right after one. The real fix is to move uploads to S3-compatible storage (`@aws-sdk/client-s3` is in the approved list; Railway buckets are S3-compatible), then remove the volume. Needs the owner's go-ahead (production data move).
- Partitions: the worker job `analytics-partitions` creates the next 3 months of `analytics_events` and `share_events` every night. If it fails, rows land in the `_default` partition and the next month's partition cannot be created until they are moved.

## Scaling (2–3 M registered users)

Region: everything runs in Railway Europe-West (Amsterdam). Keep Postgres, Redis, api, worker and web in one
region; cross-region hops add 80+ ms to every query.

**What scales by adding replicas:** `api` and `web` are stateless. Rate limits, the Socket.IO room feed
(Redis adapter), daily boards and league seats live in Redis; the browser uses WebSocket only, so no sticky
sessions are needed. Keep `worker` at 1 replica (its ticks assume one runner; BullMQ jobs are safe either way).

**Connections:** each api/worker process opens up to `DB_POOL_MAX` (default 20) Postgres connections.
`(api replicas + worker replicas) × DB_POOL_MAX` must stay below Postgres `max_connections` (100 by default,
leave ~10 for admin and migrations). Example: 4 api + 1 worker at 20 = 100 is already too many, so set
`DB_POOL_MAX=10` once there are more than 3 api replicas (8 api + 1 worker at 10 = 90). Do not go below 10:
a k6 run showed that a pool smaller than the number of concurrent transactions makes game completions time
out. Beyond that, put PgBouncer (Railway offers it on its Postgres) in front, or raise `max_connections` with
the database's memory.

**Rough capacity:** one api process served about 430 req/s of mixed user flows in the local load test
(`infra/load/flows.mjs`). A busy evening with 30 000 people online, each making a request every few seconds,
is 5 000–10 000 req/s: plan 10–20 api replicas and 4–8 web replicas at that point, and give Postgres
8 vCPU / 8 GB or more. Those sizes need the Railway Pro plan. Grow step by step and watch the p95 alert.

**Proxy hops:** `TRUST_PROXY_HOPS=1` on the api. The web app reaches the api over the private network and
passes the edge's `X-Forwarded-For` through unchanged, so one hop gives the real client IP. With `0` every
person would share the web server's IP and the per-IP limits would lock everyone out at once.

**Big-table changes:** create indexes on large tables with `CREATE INDEX CONCURRENTLY` in a raw migration
(Prisma writes a plain `CREATE INDEX`, which blocks writes while it builds). The `20261209000000_scale_indexes`
migration ran before launch, on small tables.

**Load test:** `node infra/load/flows.mjs <base-url> <concurrency> <seconds>` against staging only; it creates
guests and answers one quiz. The API under test needs `TRUST_PROXY_HOPS=1`.

## Files (uploads)

Creative images and sponsor contracts are written to `UPLOAD_DIR` (default `./uploads`). **Mount a persistent volume there on Railway** (and include it in backups), otherwise files vanish at every deploy. Production: volume `api-uploads` is mounted on the api service at `/data`, and `UPLOAD_DIR=/data/uploads` (since 2026-12-09). A volume pins the api to one replica on Railway; before adding api replicas, move uploads to S3-compatible storage (TZ 9.1). Creative images are served publicly at `/api/v1/uploads/<id>` with a one-year cache; contracts only through the signed-in admin or cabinet.

## Domain

Production web: `https://davra.up.railway.app` (Railway service domain of `web`, renamed with
`update-domain`). On any domain change set `WEB_BASE_URL` on web, api and worker and `WEB_ORIGINS` on api and
worker; the API re-registers the Telegram webhook and the chat menu button at start-up. Two BotFather URLs are
manual: the Main Mini App URL and the `/myapps` Web App URL. A custom domain (e.g. `davra.uz`) is added with
`generate-domain` + the DNS records Railway returns, then the same variables.

## Load scripts

Load scripts and how to run them: `infra/load/README.md`. Run `smoke.k6.js` after every deploy.

## Bot look (profile, welcome picture, notifications)

- On every start in webhook mode the API sets, in uz/ru/en: the bot description (shown in an empty chat), the short description (profile and share preview) and the menu button (opens the Mini App). Texts live in `apps/api/src/modules/bot/bot.messages.ts` (`welcomeAbout`, `welcomeShort`, `menuButton`).
- Pictures are served by the web app from `apps/web/public/bot/`: `welcome_uz.jpg`, `welcome_ru.jpg`, `welcome_en.jpg` (welcome message, headline written on the picture), `banner.jpg` (prize, milestone, streak reward and league messages), `letter.jpg` (secret letter messages), `avatar.jpg` (profile picture). Telegram downloads them from `WEB_BASE_URL`, so it must be public https; otherwise messages go out as plain text.
- Profile picture: set `BOT_PROFILE_PHOTO_SYNC=true` for one deploy (the API uploads `avatar.jpg`), then remove it. Or upload `avatar.jpg` in BotFather: `/setuserpic`.
- The big picture shown above the description in an empty chat cannot be set through the Bot API. In BotFather: `/setdescriptionpic`, choose the bot, send `apps/web/public/bot/welcome_uz.jpg`.
- To change a picture, replace the file and deploy; Telegram caches by URL, so rename the file if an old one keeps showing.

## Admin panel sign-in

- Address: `<site>/admin` (production: `https://davra.up.railway.app/admin`), best on a computer.
- First Super Admin: set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` (12+ characters, 3 character classes) on the `api` service. On start-up the API creates that account once, only while no admin exists (`ContentSyncService`, logged as `content synced: {"admin":1,...}`).
- First sign-in: email + that password, then a new password, then a 2FA enrolment (scan the QR with Google Authenticator or similar and enter the code). Later sign-ins ask for the password and the 6-digit code. Keep the 2FA secret safe; there is no self-service reset.
- After the account exists, remove `ADMIN_BOOTSTRAP_PASSWORD` from Railway.
- Two-step sign-in (TOTP) can be switched off temporarily with `ADMIN_REQUIRE_2FA=false` on the `api` service: the password alone then signs in and critical actions skip the code. Default is on. Turn it back on (remove the variable) before real staff or sponsors get access.
