# Progress

Newest first. Each entry: what was done, what is left, which TZ §13 criteria were closed.

## M1 — Identity (2026-12-07) ✅

- Done:
  - M1.1 Schema: users (+signup src/ref), guest_identities, telegram_identities, user_settings, user_consents,
    user_sessions, user_devices, user_status_history, user_merges, telegram_link_tokens. Append-only DB triggers
    on status history, consents and merges.
  - M1.2 `POST /auth/guest`: name only, moderated; guest token (httpOnly cookie + localStorage backup); 6-char
    recovery code (stored as a peppered hash).
  - M1.3 HS256 access JWT (1 h, no library), device-bound refresh tokens (30 d) with rotation and reuse detection
    that revokes the whole family; `/auth/refresh`, `/auth/logout`.
  - M1.4 `POST /auth/telegram`: server-side initData HMAC-SHA256, `auth_date` ≤ 24 h, forged/foreign/expired rejected.
  - M1.5 `/auth/telegram-link` (initData, Login Widget or bot deep-link token) + transactional merge with a
    participant registry for later modules; old guest tokens resolve to the surviving profile.
  - M1.6 `POST /auth/recover`: rotates code and token; rate limited (5/15 min, 20/day per IP); never opens a
    Telegram-verified profile (prize protection).
  - M1.7 Redis fixed-window rate-limit guard (IP or user), 429 + `Retry-After`.
  - M1.8 `GET/PATCH /me`, `POST /me/consents`, `POST /me/delete-request` (status history).
  - M1.9 Web: same-origin API client with serialized refresh, guest onboarding, recovery screen, Mini App
    auto sign-in (Telegram script loaded only inside Telegram), "Connect Telegram" via bot deep link.
  - Basic moderation filter for names (uz Latin/Cyrillic, ru, en; links; phones) — full module in M4.
- Tests: api 70 (unit + integration on a separate test DB), web 6 unit + 8 e2e (incl. Mini App sign-in with
  signed initData).
- Left / notes:
  - Bot side of the deep-link flow (`/start link_<token>` → `AuthService.confirmLink`) lands in M3.
  - Initial JS of the home page is 192 KB gzip (Q33) — watch in M2.
  - CI cannot run: GitHub reports the account is locked due to a billing issue (owner action needed).
  - New open questions Q31–Q34.
- TZ §13 criteria closed: **13.1.3** (guest → Telegram keeps data; recovery code works),
  **13.1.4** (one profile across Telegram and Web; initData verified on the server). 13.1.2 is partly covered
  (no login wall on the web); the friend-link flow itself is M2.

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
