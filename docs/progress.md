# Progress

Newest first. Each entry: what was done, what is left, which TZ §13 criteria were closed.

## M0 — Foundation (2026-12-07) ✅

- Done:
  - M0.1 pnpm workspaces + Turborepo; shared TS/ESLint/Prettier config; `apps/api`, `apps/web`, `packages/shared`.
  - M0.2 `infra/docker-compose.yml` (PostgreSQL 16, Redis 7).
  - M0.3 NestJS: validated env, Prisma 7 (pg adapter), Redis (ioredis), `/api/v1/health`, `/api/v1/health/ready`,
    unified error body, OpenAPI at `/api/docs`.
  - M0.4 Next.js 16 + next-intl 4 (uz default, ru, en; browser language detection), key-parity test for dictionaries.
  - M0.5 Prisma baseline migration (`users`, `system_settings`) + idempotent seed.
  - M0.6 GitHub Actions CI: format, migrate, lint, typecheck, tests (with Postgres/Redis services), build, e2e.
  - M0.7 `.env.example`, `.gitignore`.
- Versions: TypeScript 6.0 (typescript-eslint and Nest CLI do not support 7 yet), Prisma 7.10 (8.0 is still RC),
  ESLint 9 (Next lint plugins do not support 10 yet), Playwright 1.63 (matches the preinstalled browser).
- Tests: shared 3, web 6 unit + 4 e2e, api 6 (3 env unit + 3 health integration against real DB/Redis).
- Left: nothing for M0. CI result is checked on the first push.
- TZ §13 criteria closed: none (M0 is infrastructure).

## Stage 1 — TZ read and plan (2026-12-07)

- Done: `docs/tz.md` (TZ 3.0 copied as the single source of truth), `CLAUDE.md`, `docs/plan.md`,
  `docs/architecture.md`, `docs/open-questions.md` (30 questions with recommendations).
- Left: owner decisions on ⛔ items Q12–Q16 and the library list Q20.
- TZ §13 criteria closed: none yet.

## Stage 0 — Legacy cleanup (2026-12-07)

- Legacy code archived in branch `legacy-archive` (commit `b74bcd7`); tag `legacy-20261207` exists locally only
  (the session could not push tags — the owner creates it on GitHub).
- Legacy files removed in `chore: remove legacy code (archived in legacy-archive)`.
