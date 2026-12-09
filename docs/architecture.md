# Davra — architecture (draft v1)

Source: `docs/tz.md` §9. This document describes modules, data flows, the first DB schema draft (TZ 9.3)
and the API groups (TZ 9.4). It changes as milestones land; the TZ wins on conflict.

## 1. Shape of the system

Modular monolith (TZ 9): one NestJS application with strict module boundaries plus separate worker processes
for queues. One Next.js application serves the guest Web App, the Telegram Mini App, the admin panel and the
sponsor cabinet (route groups, code-split per area).

```
                 Instagram / Telegram chats / groups / channels
                                   │  (links with ref + src)
            ┌──────────────────────┼─────────────────────────┐
            ▼                      ▼                         ▼
   Web (guest-first)        Telegram Mini App           Telegram Bot (grammY)
   apps/web (Next.js)       apps/web (same app)         apps/api → BotModule
            │ REST /api/v1 + Socket.IO                       │ webhook /webhooks/telegram
            └──────────────────────┬─────────────────────────┘
                                   ▼
                        apps/api (NestJS, HTTP + WS)
                                   │
        ┌───────────────┬──────────┼──────────────┬───────────────────┐
        ▼               ▼          ▼              ▼                   ▼
   PostgreSQL 16     Redis 7    BullMQ queues   S3-compatible      PostHog / Sentry
   (Prisma)          (cache,    → apps/api      storage + CDN      (analytics, errors)
                      rate limit, worker entry   (cards, assets)
                      leaderboards,
                      socket adapter)
```

Processes (same codebase, different entrypoints):

| Process  | Entrypoint               | Role                                                                                             |
| -------- | ------------------------ | ------------------------------------------------------------------------------------------------ |
| `api`    | `apps/api/src/main.ts`   | HTTP API, Socket.IO gateway, Telegram webhook                                                    |
| `worker` | `apps/api/src/worker.ts` | BullMQ processors: broadcast, notifications, subscription re-checks, card render, scheduled jobs |
| `web`    | `apps/web`               | SSR pages (share previews), Mini App, admin, sponsor cabinet                                     |

## 2. Backend modules (`apps/api/src/modules`)

| Module           | TZ            | Responsibility                                                                                                            |
| ---------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `config`         | 9             | Typed env loading/validation                                                                                              |
| `prisma`         | 9.3           | DB client, transaction helpers                                                                                            |
| `redis`          | 9.1           | Redis client, cache helpers                                                                                               |
| `health`         | M0            | `/health` liveness, `/health/ready` (DB + Redis)                                                                          |
| `auth`           | 3, 7.3        | Guest token, recovery code, Telegram initData HMAC, JWT access/refresh, guest→Telegram link and profile merge             |
| `users`          | 3.4           | Profile, settings, consents, statuses + history, deletion requests, devices                                               |
| `i18n`           | 9.6           | Translation table (DB overrides) and export for the web                                                                   |
| `moderation`     | 7.1, 7.2      | Word filter (uz Latin/Cyrillic, ru, en), phone/link/spam detection, AI classifier hook, reports, blocks, moderation queue |
| `game-engine`    | 4.8           | Game catalog/configs, sessions with signed tokens, server-side scoring, idempotent completion, XP grant, anti-cheat flags |
| `gamification`   | 2.3           | XP journal, levels, streaks (+ freeze), leagues, achievements, friend-count tiers (Silver/Gold/Diamond), regions contest  |
| `biz`            | 4.1           | Question bank selection, quiz creation, friend answers, leaderboard, question quality metrics                             |
| `letters`        | 4.2           | Letter boxes, letters, unlock rules, daily word reveal                                                                    |
| `cards`          | 4.3           | Card templates, unlocks (friend/level/sponsor), card constructor                                                          |
| `share`          | 2.2           | Share links (`startapp`/web, `ref`, `src`), Satori+resvg renderer (1080×1920, 1200×630), share events                     |
| `games`          | 4.4, 4.7      | BLITZ, SO‘Z TOP, REAKSIYA, MEMORY, TAXMIN, daily challenge, duels                                                         |
| `groups`         | 4.5           | Group challenges, rate-limited group card edits                                                                           |
| `live-room`      | 4.6           | Real-time rooms (Socket.IO), countdown, live leaderboard, rejoin, idle close                                              |
| `referrals`      | 2.1, 7.5      | Referral tracking, qualification (Telegram-verified + 2 games on different days), rewards                                 |
| `bot`            | 3.3           | grammY: `/start`, startapp routing, inline mode, `startgroup`, my_chat_member, 403 handling                               |
| `notifications`  | 2.3, 9.2      | Notification rules, per-user batching, daily caps, priority queue (security > prize > service > ads)                      |
| `sponsors`       | 5.3, 5.4, 8.3 | Sponsors, sponsor users, contracts, assets, sponsor cabinet API (aggregates only)                                         |
| `campaigns`      | 5             | Campaigns, 10 formats, placements, creatives, price list, ad slots, web ad network + control group                        |
| `gates`          | 5.1           | Channel gates, `getChatMember` checks (Redis 30 min cache), 24 h / 7 d re-checks, fail-open                               |
| `broadcasts`     | 5.2           | Segments, schedule, 25 msg/s throttle (paid mode setting), weekly cap, opt-out, delivery report                           |
| `prizes`         | 6             | Prizes, inventory, allocations, dynamic daily limit, winners, claim flow                                                  |
| `vouchers`       | 6.2, 6.3      | Batches (CSV/Excel import), encrypted codes, lifecycle, `SKIP LOCKED` assignment, idempotency, sponsor deep-link adapters |
| `finance`        | 8.2           | Invoices, payments (manual mark), financial journal                                                                       |
| `admin`          | 8             | Admin users, RBAC (roles → permissions), 2FA, audit log, second confirmation for critical actions, settings               |
| `analytics`      | 11            | Event dictionary, event ingestion → PostHog + internal tables, K-factor, dashboards, CSV/Excel export                     |
| `external-games` | 4.8           | HTML5 SDK: allowed origins, signed score callback, licenses                                                               |

Module rule: a module talks to another module only through its exported service; no cross-module Prisma writes
to tables owned by another module. Append-only journals are written only by their owning module.

## 3. Key data flows

### 3.1 Guest entry (TZ 3.1)

1. `POST /auth/guest {name, lang, region?, ref?, src?}` → moderation of `name` → create `users` + `guest_identities`.
2. Response: access JWT (1 h), refresh token (30 d, bound to a device id), `guest_token` (signed, httpOnly cookie +
   localStorage backup) and a 6-character recovery code (shown once, stored as a hash).
3. `POST /auth/recover {code, name?}` restores the guest profile on a new browser (rate limited).

### 3.2 Telegram entry (TZ 3.2)

1. Mini App sends raw `initData` → `POST /auth/telegram`.
2. Server verifies HMAC-SHA256 with the bot token, rejects `auth_date` older than 24 h, upserts `telegram_identities`.
3. If the request also carries a valid guest token → link + merge (3.3 below).

### 3.3 Guest → Telegram link and merge (TZ 3.1)

One DB transaction: move quizzes, letter boxes, letters, cards, duels, sessions, referrals to the surviving user;
XP journal entries are re-pointed (never deleted); streak/level = max of both; record a `user_merge` audit entry.
If the Telegram user already has a profile, the Telegram profile survives and the guest profile becomes `merged`.

### 3.4 BIZ (TZ 4.1)

Author: name → choose count (10/15/20/10–30) → server picks questions (seasonal + daily sections, quality-filtered)
→ author answers one by one (“another question” swaps) → quiz published → share screen.
Friend: open link (no gate, no login; guest auto-created on first answer) → answers → server scores
(correct options never leave the server) → podium/leaderboard → “create your own”.

### 3.5 Share card (TZ 2.2)

Implemented in M2 as web route handlers: `GET /card/quiz/:publicId/story` (1080×1920, with the "link here"
frame) and `/preview` (1200×630, used as `og:image`). They render with `next/og` (Satori + resvg-wasm, bundled
with Next.js, so no extra dependency) and the Inter Bold font in `apps/web/assets/fonts` (SIL OFL; covers Uzbek
Latin and Cyrillic). Text comes from the `card` translation namespace in the quiz language. Responses are
HTTP-cacheable (`s-maxage=86400`), so a CDN in front of the web app is the cache; `share_assets` + S3 are
deferred until a card shows per-user data (M4 card constructor). The e2e suite asserts < 300 ms for a warm render.
Share links: web `/q/<id>?ref=<userPublicId>&src=<source>`, Mini App `t.me/<bot>/<app>?startapp=<codec>`;
funnel events go to `share_events` (`POST /share-events` from the client; create/publish/answer server-side).

### 3.5a Bot and notifications (TZ 3.3, 9.2) — implemented in M3

- `BotModule` owns the grammY `Bot` (botInfo from config, no `getMe` at start). `BotUpdatesModule` (API process
  only) registers `/start` payload routing (`link_<token>`, `create`, share codec), inline mode, and
  `my_chat_member`; updates arrive at `POST /api/v1/webhooks/telegram` (secret header, constant-time compare)
  or by long polling when `TELEGRAM_BOT_MODE=polling`. `pnpm --filter @davra/api bot:set-webhook <https origin>`
  registers the webhook.
- Reachability: `telegram_identities.bot_started_at` / `write_access_at` (initData `allows_write_to_pm`, Mini App
  `requestWriteAccess`, `/start`) vs. `bot_blocked_at` (403 or `my_chat_member: kicked`).
- `NotificationsService.notify(user, kind, payload)` → outbox row in `notifications` → BullMQ `notifications`
  queue (priority security 1 > prize 2 > service 3 > ads 4). Daily caps use an atomic Redis counter per
  user/kind/Tashkent day; over the cap: digest job (one per user/kind/day, 20:00 local) or skip.
- Worker (`node dist/worker.js`): BullMQ limiter `TELEGRAM_SEND_RATE_PER_SEC` (25/s, shared in Redis), per-chat
  1 msg/s via `SET NX PX 1000` + `moveToDelayed`, 429 → `worker.rateLimit(retry_after)`, 403 → user unreachable
  and their queued messages skipped. Maintenance queue runs the question-quality job at 03:10 Tashkent.

### 3.6 Channel gate (TZ 5.1)

Only before _creating_ own content in the Mini App. `GET /gates/active` → up to 2 channels → `POST /gates/:id/check`
→ `getChatMember` (cached 30 min in Redis) → pass. Any Telegram error → pass (fail-open) + `gate_check_failed` event.
BullMQ delayed jobs re-check after 24 h and 7 d → `subscription_checks` → sponsor report.

### 3.7 Voucher assignment (TZ 6.3)

```sql
BEGIN;
INSERT INTO prize_allocations (idempotency_key, ...) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id;
-- if nothing returned → already granted, return existing
SELECT id FROM vouchers WHERE prize_id = $1 AND status = 'available'
  ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1;
UPDATE vouchers SET status = 'assigned', user_id = $2 WHERE id = $3;
UPDATE prize_inventory SET assigned = assigned + 1 WHERE prize_id = $1;  -- CHECK (remaining >= 0)
INSERT INTO voucher_events (...);                                         -- append-only
COMMIT;
```

### 3.8 Broadcast (TZ 5.2, 9.2)

Admin builds segment → snapshot into `broadcast_deliveries` (chunked) → BullMQ queue with a global limiter
(25 jobs/s, or paid-mode limit) → grammY send → 403 marks user `bot_unreachable` → 429 re-queues after `retry_after`.
Weekly ad cap per user enforced at snapshot time and again at send time.

### 3.9 Group card (TZ 4.5)

Leaderboard changes mark the challenge dirty in Redis; a per-group scheduler edits the card at most once per 30 s
and keeps the per-group send budget under 20/min.

## 4. DB schema — first draft (TZ 9.3)

Conventions: `id` is `uuid` (v7 where ordering helps) unless noted; every table has `created_at`, `updated_at`;
status columns are Postgres enums; money is `numeric(14,2)` + `currency`; `*_events`/journals are append-only
(no UPDATE/DELETE grants for the app role, enforced by a trigger). `game_events`, `campaign_events`,
`share_events` are range-partitioned by month (raw SQL migration).

### Users

- `users` — id, display_name, avatar_url, lang, region_code, age_group (`13_15|16_17|18_plus`), status
  (`active|inactive|bot_unreachable|suspicious|restricted|blocked|deletion_requested|merged`), merged_into_id,
  is_telegram_verified, last_active_at.
- `guest_identities` — user_id, token_hash, recovery_code_hash, device_fingerprint, ip_hash, last_seen_at.
- `telegram_identities` — user_id (unique), telegram_id (bigint, unique), username, first_name, is_premium,
  language_code, bot_started_at, bot_blocked_at.
- `user_settings` — user_id, notify_flags (jsonb), ads_opt_out, letters_signed_only, letters_anonymous_off.
- `user_consents` — user_id, kind (`terms|privacy|ads`), version, granted_at, revoked_at.
- `user_sessions` — id, user_id, device_id, refresh_token_hash, expires_at, revoked_at.
- `user_devices` — id, user_id, fingerprint, user_agent, first_seen_at.
- `user_status_history` — user_id, from_status, to_status, reason, actor_admin_id (append-only).

### Gamification

- `xp_transactions` — user_id, amount (signed), reason, source_type, source_id, idempotency_key (unique) — append-only.
- `user_levels` — user_id, level, xp_total (materialized from the journal).
- `streaks` — user_id, current, best, last_day, freeze_available_week.
- `leagues`, `league_members` — weekly groups of 30, tier, week_start, xp_week, rank.
- `achievements`, `user_achievements`.
- `region_scores` (added) — region_code, season_id, points (Redis sorted set is the hot copy).

### Games

- `games` — id, code (`biz|letters|cards|blitz|soz_top|duel|group_challenge|live_room|reaksiya|memory|taxmin|external`), enabled.
- `game_configs` — game_id, key/value jsonb (XP, attempts, duration).
- `game_sessions` — id, user_id, game_id, seed, token_hash, started_at, completed_at, score, flags.
- `game_results` — session_id, score, details jsonb, suspicious.
- `game_events` (partitioned) — event_id (unique), session_id, type, payload.
- `question_bank` — id, lang, category, section, season_id, text, options jsonb, correct_index (server only), level (CEFR), status, quality stats.
- `word_bank` — id, lang, word, translations jsonb, level.
- `daily_challenges` — date, blitz_set, soz_top_puzzle.

### BIZ and letters

- `quizzes` — id, author_id, title, question_count, season_id, skin_id, tier (`none|silver|gold|diamond`), friends_answered, status.
- `quiz_questions` — quiz_id, position, question_id (nullable for custom), custom_text, options jsonb, author_choice (server only).
- `quiz_answers` — quiz_id, user_id, answers jsonb, score, device_id; unique (quiz_id, user_id).
- `letter_boxes` — id, owner_id, unlock_rule_id, signed_only, anonymous_off, status.
- `letters` — id, box_id, author_id, is_anonymous, body, moderation_status, revealed_word_count, removed_by_owner.
- `letter_unlock_rules` — id, kind (`season_date|weekly_sunday_21|friends_3|birthday`), at (timestamptz), timezone `Asia/Tashkent`.

### Cards and skins

- `seasons` — id, code, starts_at, ends_at, hero_mechanic.
- `skins` — id, season_id, sponsor_id?, assets jsonb.
- `card_templates` — id, season_id, kind (`greeting|result`), locked, unlock_methods, sponsor_id?.
- `template_unlocks` — user_id, template_id, method (`friend|level|sponsor_task`).
- `share_assets` — object_type, object_id, format, content_hash, url.
- `share_events` (partitioned) — object_type, object_id, ref_user_id, src, event (`clicked|opened`).

### Groups and rooms

- `group_challenges`, `group_challenge_members` — chat_id, game_id, ends_at, message_id, last_edit_at.
- `rooms`, `room_members`, `room_events` — live_room; code, owner_id, game_id, state, last_activity_at.
- `duels` — id, game_id, seed, challenger_id, opponent_id, results, rematch_of.

### Referral

- `referrals` — inviter_id, invitee_id (unique), src, qualified_at.
- `referral_rewards` — referral_id, reward_type, granted_at.

### Sponsors and campaigns

- `sponsors`, `sponsor_users`, `sponsor_contracts`, `sponsor_assets`.
- `campaigns` — sponsor_id, format (10 values), status (`draft|pending|approved|active|paused|finished|rejected|cancelled`), budget, starts_at, ends_at, limits jsonb.
- `campaign_placements`, `campaign_creatives` (moderation_status), `price_list`.
- `channel_gates` — campaign_id, chat_id, invite_link, target_count, passed_count, active.
- `subscription_checks` — gate_id, user_id, stage (`initial|24h|7d`), result — append-only.
- `sponsor_tasks`, `task_completions`, `campaign_events` (partitioned).

### Broadcast

- `broadcasts` — template jsonb, segment_id, scheduled_at, mode (`free|paid`), status.
- `broadcast_segments` — filter jsonb.
- `broadcast_deliveries` — broadcast_id, user_id, status (`queued|delivered|blocked|failed|clicked|opted_out`), error.

### Prizes and vouchers

- `prizes` — sponsor_id, type, title, validity_days, daily limit settings (k, min, max, mode).
- `prize_inventory` — prize_id, total, allocated, assigned, redeemed, expired, revoked; CHECK each ≥ 0 and assigned ≤ total.
- `prize_allocations` — prize_id, campaign_id, user_id, idempotency_key (unique), status.
- `daily_prize_limits` — prize_id, date, computed, approved, used.
- `prize_winners` — allocation_id, source (`league|tournament|daily|streak|task|final|draw`), approved_by, claim_deadline.
- `voucher_batches` — sponsor_id, prize_id, file_name, imported_by, count.
- `vouchers` — batch_id, prize_id, code_ciphertext, code_hash (unique), status, user_id, expires_at.
- `voucher_events` — voucher_id, from_status, to_status, actor, reason — append-only.

### Moderation

- `reports` (unique reporter + target), `moderation_actions` (append-only trigger), `word_filters` (admin-editable stems/words,
  merged into the built-in dictionary, 60 s cache), `user_blocks`, `user_restrictions` (kind `letters`, expiry).
- No separate queue table: the moderator queue is a query over `letters` with status `held` (classifier) or reported.
- Text pipeline: `WordFilterService.check` (profanity, links, phones, spam, length) → `ContentClassifier` (stub, Q12).
  3 distinct reports auto-hide a letter or quiz and journal it. Blocks are never disclosed to the blocked user.
- Letters: locked text never leaves the server; daily word reveal is computed on read, a 10:00 Tashkent job only notifies.

### Finance

- `invoices`, `payments`, `financial_transactions` (append-only).

### Admin

- `admin_users` (totp_secret encrypted), `roles`, `permissions`, `role_permissions`, `admin_user_roles` (added),
  `audit_logs` (actor, action, entity, before jsonb, after jsonb) — append-only, `security_events`,
  `system_settings`, `translations` (key, lang, value).

## 5. API groups (TZ 9.4)

REST under `/api/v1`, OpenAPI at `/api/docs`. Every endpoint documents auth, validation, error codes and rate limit.
Error shape: `{ "error": { "code": "STRING_CODE", "message": "...", "details": {} } }`.

| Group           | Endpoints                                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Health          | `GET /health`, `GET /health/ready`                                                                                                                           |
| Auth            | `POST /auth/guest`, `/auth/telegram`, `/auth/telegram-link`, `/auth/recover`, `/auth/refresh`, `/auth/logout`                                                |
| Profile         | `GET/PATCH /me`, `GET /me/history`, `/me/rewards`, `/me/referrals`, `POST /me/delete-request`                                                                |
| BIZ             | `POST /quizzes`, `GET /quizzes/:id`, `POST /quizzes/:id/answers`, `GET /quizzes/:id/leaderboard`                                                             |
| Letters         | `POST /letter-boxes`, `POST /letter-boxes/:id/letters`, `GET /me/letters`, `POST /letters/:id/report`                                                        |
| Cards/share     | `GET /templates`, `POST /templates/:id/unlock`, `POST /share/generate`, `POST /share/events`                                                                 |
| Games           | `GET /games`, `POST /games/:id/sessions`, `POST /sessions/:id/complete`, `GET /games/:id/leaderboard`, `POST /duels`, `POST /duels/:id/accept`, `GET /daily` |
| Groups/rooms    | `POST /group-challenges`, `POST /rooms`, `POST /rooms/:id/join                                                                                               | start | leave`, WS namespace `/rooms` |
| Gates/tasks     | `GET /gates/active`, `POST /gates/:id/check`, `GET /sponsor-tasks`, `POST /sponsor-tasks/:id/complete`                                                       |
| Prizes          | `GET /prizes/active`, `GET /me/prizes`, `POST /prizes/:id/claim`, `GET /me/vouchers`                                                                         |
| Sponsor cabinet | `/sponsor/dashboard`, `/sponsor/campaigns`, `/sponsor/prizes`, `/sponsor/reports`, `/sponsor/invoices`                                                       |
| Admin           | `/admin/*` CRUD per module, `/admin/broadcasts`, `/admin/vouchers/import`, `/admin/moderation`, `/admin/analytics`, `/admin/audit-logs`, `/admin/settings`   |
| Webhooks        | `POST /webhooks/telegram`, `POST /webhooks/sponsors/:id/redemption` (HMAC-signed)                                                                            |

## 6. Cross-cutting

- **Auth guards:** `GuestOrTelegram` (any user), `TelegramVerified` (prizes, vouchers, rewards), `AdminPermission('x.y')`, `SponsorScope`.
- **Rate limiting:** Redis sliding window by IP, user and endpoint (TZ 7.3 examples: quiz create 10/h, letter 20/h).
- **Idempotency:** `Idempotency-Key` header for completions, claims, imports; unique constraints in DB.
- **i18n:** next-intl JSON dictionaries in `apps/web/messages/{uz,ru,en}.json` are the source; the `translations`
  table holds admin overrides merged at runtime (see open question Q11).
- **Observability:** pino JSON logs, Sentry, Prometheus metrics (`/metrics`), queue length gauges.
- **Time:** all timestamps UTC in DB; business schedules use `Asia/Tashkent`.

## 7. Approved libraries

Implied by the stack (no further approval needed): `turbo`, `typescript`, `eslint` + `typescript-eslint`, `prettier`,
`next`, `react`, `next-intl`, `@nestjs/*` (core, common, platform-express, config, swagger, schedule, websockets,
platform-socket.io, terminus, throttler), `prisma` + `@prisma/client`, `bullmq`, `ioredis` (BullMQ's Redis client),
`socket.io`, `socket.io-client`, `@socket.io/redis-adapter`, `grammy` (+ official grammY plugins), `satori`,
`@resvg/resvg-js`, `sharp` (owner-approved 2026-12-09: PNG card to JPEG for Telegram inline photos), `vitest`, `@playwright/test`, `supertest`, `class-validator`, `class-transformer`
(NestJS validation), `reflect-metadata`, `rxjs`.

Added in M0 because the stack requires them (recorded here for the owner):

- `@prisma/adapter-pg` + `pg` — Prisma 7 needs a driver adapter; this is the official PostgreSQL one.
- `unplugin-swc` + `@swc/core` — Vitest uses esbuild, which does not emit decorator metadata; NestJS DI needs it.
- `eslint-config-next` — official Next.js lint rules (pins ESLint to 9.x until its plugins support ESLint 10).
- `@nestjs/cli`, `@nestjs/testing` — Nest build/watch and the testing module.

Proposed, to be confirmed by the owner (see open-questions Q20): `pino`/`nestjs-pino` (logs), `@sentry/node`,
`@sentry/nextjs`, `posthog-node`, `posthog-js`, `prom-client`, `otplib` (admin 2FA), `exceljs` (Excel import/export),
`csv-parse`, `pdfkit` (PDF reports), `@aws-sdk/client-s3` (S3 storage), `zod` (shared env/schema validation),
`k6` (load testing, a dev tool).

Approved by the owner 2026-12-08: `exceljs`, used only on the server to write `.xlsx` report downloads (`modules/reports`).

## 8. Admin panel notes (M5)

- All staff endpoints live under `/api/v1/admin` (cookie `davra_admin`, `Path=/api/v1/admin`, httpOnly, SameSite=Strict) and are guarded by `AdminGuard`: session → CSRF header `X-Davra-Admin: 1` on mutations → permission check → optional `@RequireReauth()`.
- Permissions are DB rows (`permissions`, `roles`, `role_permissions`, `admin_user_roles`); the seed only adds missing permissions to built-in roles, so custom edits survive upgrades.
- Settings: `SettingsService` (15 s cache) is the single reader of `system_settings`; games are `games.<code>` JSON keys and `assertGameEnabled` is called in every game write path.
- Translations: `translations(lang,key,value)` overrides, served by `GET /i18n/:lang`, merged by `apps/web/src/i18n/request.ts` (`overrides.ts`).
