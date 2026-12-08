# Davra — permanent rules for Claude Code

Davra is a social gaming platform for Uzbekistan: a guest-first Web App, a Telegram Mini App and a Telegram bot, all on one backend.
The single source of truth is `docs/tz.md` (TZ 3.0). Plan: `docs/plan.md`. Architecture: `docs/architecture.md`.
Open questions: `docs/open-questions.md`. Progress: `docs/progress.md`.

- Talk to the project owner in **Uzbek**. Code, commit messages and code comments are in **English**.
- Never invent features. If the TZ is unclear, pick the most conservative option, leave `// TODO(TZ x.y): ...`
  in code and add an entry to `docs/open-questions.md`.

## Stack (do not change without asking)

| Area                                     | Choice                                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| Language                                 | TypeScript everywhere (strict)                                                    |
| Monorepo                                 | pnpm workspaces + Turborepo                                                       |
| Web + Mini App + admin + sponsor cabinet | Next.js (App Router), Telegram Web Apps SDK, next-intl                            |
| API                                      | NestJS (REST `/api/v1`, OpenAPI via `@nestjs/swagger`)                            |
| DB                                       | PostgreSQL 16 + Prisma (raw SQL migrations for CHECKs, partitions, `SKIP LOCKED`) |
| Queues                                   | BullMQ on Redis 7                                                                 |
| Real-time                                | Socket.IO + Redis adapter                                                         |
| Bot                                      | grammY, a module inside `apps/api`                                                |
| Share cards                              | Satori + resvg                                                                    |
| Tests                                    | Vitest (unit/integration), Playwright (e2e)                                       |

Before adding any library that is not listed here or in `docs/architecture.md` → "Approved libraries",
state the reason and ask the owner.

## Layout

```
apps/
  api/            NestJS: HTTP API, WebSocket gateway, grammY bot, BullMQ workers (separate entrypoint)
    prisma/       schema.prisma, migrations, seed
    src/modules/  one folder per domain module (auth, users, biz, letters, ...)
  web/            Next.js: guest web, Telegram Mini App, /admin, /sponsor
    messages/     next-intl dictionaries: uz.json (Latin), ru.json, en.json
packages/
  shared/         Types, constants, codecs shared by api and web (startapp codec, regions, event names)
docs/             tz.md, plan.md, architecture.md, open-questions.md, progress.md
infra/            docker-compose and ops scripts
```

## Commands (run from repo root)

| Purpose                | Command                                            |
| ---------------------- | -------------------------------------------------- |
| Install                | `pnpm install`                                     |
| Start Postgres + Redis | `docker compose -f infra/docker-compose.yml up -d` |
| Dev (all apps)         | `pnpm dev`                                         |
| Dev worker (queues)    | `pnpm --filter @davra/api dev:worker`              |
| Lint                   | `pnpm lint`                                        |
| Typecheck              | `pnpm typecheck`                                   |
| Unit/integration tests | `pnpm test`                                        |
| All gates before push  | `pnpm verify` (format, lint, typecheck, tests)     |
| E2E tests              | `pnpm test:e2e`                                    |
| DB migrate (dev)       | `pnpm db:migrate`                                  |
| DB seed                | `pnpm db:seed`                                     |
| Generate Prisma client | `pnpm db:generate`                                 |
| Build                  | `pnpm build`                                       |

## Unbreakable rules

- No payments from users, ever: no Telegram Stars invoices, no paywall, no premium subscription, no paid unlock.
  Locked items open only through a friend invite, a level, or a sponsor task.
- No betting, stakes, deposits or money prizes.
- Score, XP, rating, referral and prizes are computed **only on the server**; correct answers are never sent to the client.
- Telegram `initData` is verified only on the server with HMAC; a Telegram ID sent by the client is never trusted.
- A person who arrives via a friend's link is never blocked by a gate or a login before their first play/answer.
  Gates appear only before creating one's own content. If the gate check fails technically, the user is let through.
- Prizes and vouchers are given only to Telegram-verified users.
- Voucher assignment: one transaction + `FOR UPDATE SKIP LOCKED` + idempotency key. Inventory never goes negative (DB CHECK).
- XP, voucher, prize and finance changes live only in append-only journals.
- Every piece of user-written text passes the moderation filter; report and block exist.
- A sponsor never sees personal data, only aggregates.
- Telegram limits: mass messages 25/s (paid mode is a separate setting), 20 messages/min per group,
  a group card is edited at most once per 30 s, `retry_after` is honored on 429.
- No hard-coded UI strings: everything goes through translation keys in uz (Latin), ru, en.
- Secrets only in `.env`; the repo contains only `.env.example`.
- No module is written only for Sellzen: everything is multi-sponsor.

## Definition of done (every task)

1. Tests, lint and typecheck pass.
2. A Prisma migration exists if the schema changed.
3. New UI strings exist in all 3 languages.
4. OpenAPI is updated (DTOs decorated, `/api/docs` renders).
5. The related TZ §13 acceptance criterion is checked.
6. `docs/progress.md` is updated.

## Workflow per task

1. Re-read the relevant TZ section.
2. Write a 3–7 line plan.
3. Write the code with tests.
4. Run lint, typecheck and tests.
5. Make a small commit whose message cites the TZ section, e.g. `feat(biz): friend answer flow (TZ 4.1)`.
6. Update `docs/progress.md`.
7. At the end of each milestone, summarize how to run and verify it.

## Git

- Enable the pre-push gate once per clone: `git config core.hooksPath .githooks` (runs `pnpm verify`).
- Work branch: `claude/busy-euler-o1maa1`. Never rewrite history or force-push unless the owner asks.
- The legacy code is archived in the `legacy-archive` branch.
