# Davra — development plan

Source: `docs/tz.md`. Each task lists: TZ section, short description, dependencies, and the acceptance
criterion (mostly TZ §13). Milestones follow the order agreed with the owner (M0 → M11).
Progress is tracked in `docs/progress.md`.

Legend for acceptance: `13.x.y` = TZ §13.x, n-th checkbox (1-based). "DoD" = the standard definition of done in `CLAUDE.md`.

## M0 — Foundation

| ID   | TZ       | Task                                                                                                                                     | Deps      | Acceptance                                              |
| ---- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------- |
| M0.1 | 9        | pnpm workspaces + Turborepo, root tsconfig/eslint/prettier, `apps/web`, `apps/api`, `packages/shared`                                    | —         | `pnpm lint typecheck test build` green on a clean clone |
| M0.2 | 9.1      | `infra/docker-compose.yml`: PostgreSQL 16, Redis 7 (+ MinIO later in M2)                                                                 | —         | `docker compose up` healthy                             |
| M0.3 | 9.1      | NestJS skeleton: config validation, Prisma module, Redis module, `/health`, `/health/ready`, OpenAPI at `/api/docs`, unified error shape | M0.1      | health e2e test passes against real DB/Redis            |
| M0.4 | 9.1, 9.6 | Next.js skeleton: App Router, next-intl (uz/ru/en), base layout, Telegram WebApp script loader, health page                              | M0.1      | page renders in 3 locales; no hard-coded strings        |
| M0.5 | 9.1      | Prisma init + first migration (baseline `users`, `system_settings`)                                                                      | M0.3      | `pnpm db:migrate` on empty DB                           |
| M0.6 | 9.1      | CI (GitHub Actions): install, lint, typecheck, unit tests, API integration tests with Postgres/Redis services, build                     | M0.1–M0.5 | CI green on push                                        |
| M0.7 | 7.3      | `.env.example` for all apps, env schema validation, `.gitignore`                                                                         | M0.3      | app refuses to start with missing required env          |

## M1 — Identity (TZ 3)

| ID   | TZ       | Task                                                                                                                                 | Deps       | Acceptance                                                         |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------ |
| M1.1 | 9.3      | Schema: users, guest_identities, telegram_identities, user_settings, user_consents, user_sessions, user_devices, user_status_history | M0.5       | migration + model tests                                            |
| M1.2 | 3.1, 7.3 | `POST /auth/guest`: name moderation (basic filter), signed guest token, recovery code (hash), device binding                         | M1.1       | guest created in 1 request; recovery code shown once               |
| M1.3 | 7.3      | JWT access (1 h) + refresh (30 d, device-bound, rotation, reuse detection), `/auth/refresh`, `/auth/logout`                          | M1.2       | refresh rotation tests                                             |
| M1.4 | 3.2      | `POST /auth/telegram`: initData HMAC-SHA256, `auth_date` ≤ 24 h, upsert identity                                                     | M1.1       | 13.1.4 (initData verified on server); forged/expired data rejected |
| M1.5 | 3.1      | `POST /auth/telegram-link` + profile merge (transactional, audit) + bot deep-link link token                                         | M1.3, M1.4 | 13.1.3 (data moves without loss)                                   |
| M1.6 | 3.1      | `POST /auth/recover` with rate limit + lockout                                                                                       | M1.2       | 13.1.3 (recovery code works)                                       |
| M1.7 | 7.3      | Redis rate-limit guard (IP/user/endpoint)                                                                                            | M0.3       | limits from settings, 429 with `Retry-After`                       |
| M1.8 | 3.4      | `GET/PATCH /me`, consents, `POST /me/delete-request`, statuses                                                                       | M1.3       | DoD                                                                |
| M1.9 | 3.1, 3.2 | Web: guest onboarding (name), Mini App auto-auth, API client with refresh, "Connect Telegram" button                                 | M1.2–M1.5  | e2e: guest → Telegram link keeps data                              |

## M2 — BIZ end-to-end (TZ 2, 4.1)

| ID    | TZ        | Task                                                                                                                                                   | Deps      | Acceptance                                            |
| ----- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | ----------------------------------------------------- |
| M2.1  | 4.1, 9.3  | Schema: question_bank (sections, season, emoji options), quizzes, quiz_questions, quiz_answers, seasons, skins                                         | M1        | migration                                             |
| M2.2  | 4.1       | Question selection (count 10/15/20/10–30, seasonal + 6 daily sections, quality filter, "another question")                                             | M2.1      | unit tests: no duplicates, ratio (Q1)                 |
| M2.3  | 4.1       | Quiz creation flow API (author answers stored server-side only)                                                                                        | M2.2      | correct answers never in any response (contract test) |
| M2.4  | 4.1, 2.2  | Friend answer flow: no gate, no login (auto-guest), one attempt, server scoring, podium + full leaderboard                                             | M2.3      | 13.1.2, 13.2.5                                        |
| M2.5  | 2.3       | Friend-count tiers (3 Silver / 10 Gold / 25 Diamond) + "k more friends"                                                                                | M2.4      | unit tests                                            |
| M2.6  | 4.1, 11.2 | Question quality metrics (hit rate, baseline, distribution) + automatic retirement job                                                                 | M2.4      | report lists out-of-range questions                   |
| M2.7  | 2.2       | Share links (`startapp` codec, web links, `ref`, `src`), share events                                                                                  | M2.3      | 13.1.6 (ref/src recorded)                             |
| M2.8  | 2.2       | Satori + resvg cards: Story 1080×1920 with link frame, preview 1200×630, S3/MinIO cache                                                                | M2.7      | 13.1.5 (≤ 300 ms, benchmark test)                     |
| M2.9  | 2.2, 4.1  | Web/Mini App screens: create (name → count → questions → share), answer, result, "create yours", Story button flow (copy link + guide), `shareToStory` | M2.4–M2.8 | 13.1.1 (e2e < 30 s, mobile viewport)                  |
| M2.10 | 4.1       | Author notifications (≤ 5/day, then digest) — hook into notification queue stub                                                                        | M2.4      | DoD                                                   |
| M2.11 | 4.1       | Seed content: sample questions in uz/ru/en per section + Navro‘z season                                                                                | M2.1      | seed runs                                             |

## M3 — Bot (TZ 3.3, 9.2)

| ID   | TZ       | Task                                                                                                                                    | Deps | Acceptance                 |
| ---- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---- | -------------------------- |
| M3.1 | 3.3      | grammY module, webhook `/webhooks/telegram` with secret token header, polling in dev                                                    | M1   | forged webhook rejected    |
| M3.2 | 3.3, 3.2 | `/start` + payload routing (link token, `t_`/`l_`/`d_`/`g_`/`p_` → Mini App button)                                                     | M3.1 | unit tests per payload     |
| M3.3 | 3.3      | Inline mode: share test/duel/card into any chat                                                                                         | M2.7 | DoD                        |
| M3.4 | 3.3      | `startgroup`, `my_chat_member` tracking, privacy mode respected                                                                         | M3.1 | DoD                        |
| M3.5 | 9.2      | Notification queue (BullMQ): priorities security > prize > service > ads, per-chat 1/s, global 25/s, daily cap 2 service msgs, batching | M3.1 | rate tests with fake clock |
| M3.6 | 3.3      | 403 handling → `bot_unreachable`, removed from queues; 429 → `retry_after`                                                              | M3.5 | unit tests                 |

## M4 — Secret letters and moderation (TZ 4.2, 7.1, 7.2)

| ID   | TZ  | Task                                                                                                                                            | Deps       | Acceptance                 |
| ---- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------- |
| M4.1 | 7.1 | Word filter: dictionaries uz Latin + Cyrillic (transliteration normalization), ru, en; phone/link/spam detection; admin-editable `word_filters` | M1         | 13.4.3 (test list caught)  |
| M4.2 | 7.1 | AI classifier interface (stub provider, Q12)                                                                                                    | M4.1       | DoD                        |
| M4.3 | 7.1 | Reports, user blocks, auto-hide at 3 reports, moderation queue, actions + audit                                                                 | M4.1       | 13.4.3 (report flow works) |
| M4.4 | 4.2 | Letter boxes, letters (500 chars, anonymous/signed), signed-only mode, under-18 filtered mode                                                   | M4.1       | DoD                        |
| M4.5 | 4.2 | Unlock rules (season date, Sunday 21:00 Tashkent, 3 friends, birthday) + daily word reveal job                                                  | M4.4       | 13.2.2                     |
| M4.6 | 7.2 | Age group at onboarding; under-13 refusal; minors' restrictions                                                                                 | M1         | DoD                        |
| M4.7 | 4.2 | Letters UI (write screen straight from link, inbox, reveal game)                                                                                | M4.4, M4.5 | e2e                        |

## M5 — Admin panel core (TZ 8)

| ID   | TZ          | Task                                                                                                      | Deps      | Acceptance                    |
| ---- | ----------- | --------------------------------------------------------------------------------------------------------- | --------- | ----------------------------- |
| M5.1 | 8.1         | admin_users, roles, permissions, role_permissions; seed 6 roles; permission guard                         | M0        | 13.4.1                        |
| M5.2 | 7.3         | Admin login + TOTP 2FA, admin sessions, login history                                                     | M5.1      | 2FA mandatory                 |
| M5.3 | 8.2.13      | Audit log interceptor (before/after), security events                                                     | M5.1      | 13.4.2                        |
| M5.4 | 8.2         | Second confirmation for critical actions (broadcast, voucher import, prize revoke, role grant)            | M5.3      | DoD                           |
| M5.5 | 8.2.2       | Users: search, profile card, status change, export/delete requests                                        | M5.1      | DoD                           |
| M5.6 | 8.2.3       | Content: game catalog/configs, question & word bank import/export, seasons/skins calendar, card templates | M5.1      | 13.2.1 (enable/disable games) |
| M5.7 | 8.2.12, 9.6 | Settings + translations editor                                                                            | M5.1      | DoD                           |
| M5.8 | 8           | Admin UI shell (`/admin`) with RBAC-aware navigation                                                      | M5.1–M5.7 | e2e per role                  |

## M6 — Sponsors and monetization (TZ 5)

| ID   | TZ       | Task                                                                                                                                                                | Deps      | Acceptance                           |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------ |
| M6.1 | 5.3, 5.4 | Sponsors, sponsor users (cabinet auth), contracts, assets; sponsor scope guard                                                                                      | M5        | 13.4.1 (no cross-sponsor access)     |
| M6.2 | 5, 5.3   | Campaigns (10 formats), price list, order → approve/reject → auto start/finish                                                                                      | M6.1      | 13.3.1                               |
| M6.3 | 5.1      | Channel gate: placement before _create_, ≤ 2 channels, `getChatMember` + 30 min cache, fail-open, join-request accepted, limits auto-off, abandonment alert (> 20%) | M6.2, M3  | 13.3.2, 13.1.2                       |
| M6.4 | 5.1      | 24 h / 7 d re-check jobs + "net subscribers" report                                                                                                                 | M6.3      | 13.3.2                               |
| M6.5 | 5.2      | Broadcast center: template, segments, schedule, 25/s limiter, paid mode setting, weekly cap, opt-out button, report                                                 | M3.5      | 13.3.3 (2 M rows simulated, 0 × 429) |
| M6.6 | 5        | Ad slots (CPM, ≤ 2/session), sponsor unlocks (CPA) with free friend alternative, branded skin/test/result card, region sponsorship                                  | M6.2      | DoD                                  |
| M6.7 | 5, 11.2  | Web ad network slot (3 moments) + 10% control group (Q13)                                                                                                           | M6.6      | DoD                                  |
| M6.8 | 8.3      | Sponsor cabinet UI: dashboard (aggregates), new order with auto price, documents                                                                                    | M6.1–M6.6 | e2e                                  |
| M6.9 | 5.1      | Optional one-time Instagram-follow offer on Web; "Continue" appears after the click; never tied to rewards                                                          | M2.9      | DoD                                  |
| M6.9 | 8.2.10   | Finance: invoices, manual payments, debt, export                                                                                                                    | M6.2      | DoD                                  |

## M7 — Prizes and vouchers (TZ 6)

| ID   | TZ       | Task                                                                                                                                        | Deps       | Acceptance                       |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------- |
| M7.1 | 6.3, 6.4 | Schema: prizes, prize_inventory (CHECKs), allocations, winners, voucher_batches, vouchers (encrypted), voucher_events (append-only trigger) | M6.1       | 13.3.5 (never negative)          |
| M7.2 | 6.2      | CSV/Excel import with duplicate rejection, second confirmation                                                                              | M7.1, M5.4 | 13.3.4 (import)                  |
| M7.3 | 6.3      | Assignment: transaction + `SKIP LOCKED` + idempotency; concurrency test with 1 000 parallel requests                                        | M7.1       | 13.3.4 (no double assignment)    |
| M7.4 | 6.6      | Dynamic daily limit per prize type (auto/manual modes)                                                                                      | M7.1       | 13.3.5                           |
| M7.5 | 6.7      | Winner flow: anti-fraud, assign, notify, claim within 7 days, return to inventory, redemption tracking (webhook + manual)                   | M7.3       | 13.3.7 (guests can't get prizes) |
| M7.6 | 6.2      | Validity (Starter 30 d, Premium 7 d, VIP 7 d) as prize config; generic deep-link adapter (Sellzen = one config row)                         | M7.5       | 13.3.6                           |
| M7.7 | 6.3      | Expiry reminders (3 days before), expiry job                                                                                                | M7.5       | DoD                              |
| M7.8 | 7.5      | Referral qualification + prize anti-fraud (devices, IP ranges, new TG accounts, per-sponsor cap)                                            | M7.5       | DoD                              |

## M8 — Retention games (TZ 2.3, 4.3, 4.4)

| ID    | TZ       | Task                                                                                                     | Deps       | Acceptance |
| ----- | -------- | -------------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| M8.1  | 4.8      | Game Engine: sessions + signed tokens, idempotent completion, server scoring, XP grant, suspicious flags | M1         | 13.2.5     |
| M8.2  | 4.4      | BLITZ (60 s, categories, speed bonus, < 300 ms flag)                                                     | M8.1       | DoD        |
| M8.3  | 4.4      | SO‘Z TOP (letters → words, translation), word bank import                                                | M8.1       | DoD        |
| M8.4  | 4.4      | Async duel + rematch                                                                                     | M8.2, M8.3 | DoD        |
| M8.5  | 2.3      | Daily challenge (5-question BLITZ + 1 SO‘Z TOP)                                                          | M8.2, M8.3 | DoD        |
| M8.6  | 2.3      | Streak (3/7/30 rewards, weekly freeze), weekly leagues (30, top-5 up), levels                            | M8.1       | DoD        |
| M8.7  | 2.1, 2.3 | Regions contest (14 + abroad) with Redis sorted sets                                                     | M8.1       | DoD        |
| M8.8  | 4.3      | Card constructor: templates, free/locked, unlock by friend/level/sponsor                                 | M2.8       | DoD        |
| M8.9  | 2.3      | Seasonal skins + calendar auto-activation, season-end film data                                          | M5.6       | DoD        |
| M8.10 | 2.1      | "Post to my channel" loop (bot as channel admin, auto-updating post)                                     | M3         | DoD        |
| M8.11 | 2.2      | Milestone Story card (1 mln, 3 mln players) for the player who crosses it, via the M2.8 renderer         | M2.8, M8.1 | DoD        |

## M9 — Groups and real-time (TZ 4.5–4.8)

| ID   | TZ  | Task                                                                                                                                 | Deps       | Acceptance               |
| ---- | --- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------ |
| M9.1 | 4.5 | Group challenge: card, play, top-10 edit ≤ 1/30 s, final result + next suggestion                                                    | M3.4, M8.1 | 13.2.3                   |
| M9.2 | 4.6 | Live room (`live_room`): Socket.IO + Redis adapter, code/link, countdown, synced questions, live leaderboard, rejoin, 2 h idle close | M8.2       | 13.2.4 (load test later) |
| M9.3 | 4.7 | REAKSIYA (< 80 ms flagged), MEMORY                                                                                                   | M8.1       | DoD                      |
| M9.4 | 4.7 | TAXMIN (admin events, options, deadline, admin result, XP; no money)                                                                 | M8.1, M5   | DoD                      |
| M9.5 | 4.8 | External HTML5 games SDK: iframe sandbox, allowed origins, signed score callback, idempotent, licenses                               | M8.1       | DoD                      |

## M10 — Analytics (TZ 11)

| ID    | TZ         | Task                                                                                               | Deps  | Acceptance                     |
| ----- | ---------- | -------------------------------------------------------------------------------------------------- | ----- | ------------------------------ |
| M10.1 | 11.3       | Event dictionary `docs/events.md` + typed emitter in `packages/shared` (Q27)                       | M1    | DoD                            |
| M10.2 | 11         | PostHog server/client integration, partitioned internal event tables                               | M10.1 | 13.1.6                         |
| M10.3 | 11.1, 11.2 | Dashboards: DAU/WAU/MAU, sources, per-loop funnels, K-factor daily/weekly, North Star              | M10.2 | 13.1.6 (K-factor on dashboard) |
| M10.4 | 11.2       | Ads/prizes/finance/moderation/question-quality reports + CSV/Excel export; sponsor aggregates only | M10.3 | DoD                            |

## M11 — Hardening (TZ 7.6, 9.5, 13)

| ID    | TZ  | Task                                                                                                 | Deps | Acceptance     |
| ----- | --- | ---------------------------------------------------------------------------------------------------- | ---- | -------------- |
| M11.1 | 9.5 | Load tests (k6): 10 000 concurrent, 1 000 rooms × 50, 500 000 completions/h, 2 M broadcast queue     | M9   | 13.2.4, 13.3.3 |
| M11.2 | 7   | Security review (Telegram surface, OWASP API Top 10, secrets, rate limits)                           | all  | findings fixed |
| M11.3 | 7.6 | Backups (daily, 7-day PITR), restore drill, Sentry, Prometheus/Grafana alerts, DLQ                   | all  | 13.4.4         |
| M11.4 | 9.5 | Performance: first screen ≤ 2 s on 3G, initial JS < 200 KB, Instagram/Telegram in-app browser checks | M2.9 | 13.1.1         |
| M11.5 | 10  | Legal pages + consent flow (texts from the lawyer)                                                   | M1.8 | 13.4.5         |

## M12 — Visual design pass (after the features are complete)

The UI is intentionally plain (default background, system fonts, unstyled text): every screen carries
`data-testid` hooks and translation keys, so a design pass changes only markup and CSS, never behaviour.

| ID    | TZ  | Task                                                                                                                                     | Deps  | Acceptance |
| ----- | --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---------- |
| M12.1 | 9.5 | Design system: tokens (colors, type, spacing), light/dark, mobile-first components, done with a design agent/skill/plugin and the owner  | M8    | review     |
| M12.2 | 4.3 | Apply it to every screen (home, quiz, BLITZ, SO'Z TOP, duel, daily, progress, letters, prizes, cards, admin, sponsor), motion and sounds | M12.1 | e2e green  |
| M12.3 | 9.5 | Re-run the performance budget (first screen ≤ 2 s on 3G, JS < 200 KB) and the in-app browser checks after styling                        | M12.2 | 13.1.1     |

## Biggest risks

1. **Scope vs. team.** The TZ assumes ~14 people for 12 weeks. With one developer the scope stays but dates move (TZ 12.1).
   Mitigation: the BIZ loop (M1–M3) first, since it is the growth engine and the launch hero.
2. **The 30-second first play (13.1.1)** across Instagram/Telegram in-app browsers with a 200 KB JS budget.
   Mitigation: SSR + minimal client JS on the friend-answer page; measure from M2.
3. **Telegram limits and broadcast scale** (2 M rows, 25/s, 429-free). Mitigation: global BullMQ limiter + per-chat budgets, simulated load in M6.
4. **Abuse of anonymous letters / minors.** Mitigation: moderation lands before letters are public (M4), conservative defaults.
5. **Voucher integrity** (double assignment, negative stock). Mitigation: DB-level guarantees (CHECK, SKIP LOCKED, unique idempotency keys) + a 1 000-concurrency test.
6. **Legal blockers** (random draws, minors' prizes, data location, AI classifier provider) — behind feature flags (Q12–Q16).
7. **Content volume** (3 000 questions, 20 000 words) is editorial work outside code (Q24).
