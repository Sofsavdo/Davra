# Launch checklist — 2026-12-08

Verified from Railway (API, worker and web run on commit `ae52cb4`, no 5xx in recent web logs, Telegram webhook registered,
real Telegram Android traffic returns 200 on `/`, `/create`, `/letters`, `/regions`, `/legal/*`, `POST /auth/telegram`).
The public URL itself could not be probed from the build sandbox (proxy blocks it).

## Blockers (production is NOT ready until these are done)

| #   | Item                                                                                                 | Who           |
| --- | ---------------------------------------------------------------------------------------------------- | ------------- |
| 1   | Final terms / privacy / contest rules from the lawyer; data-retention periods                        | owner/lawyer  |
| 2   | Railway Postgres automated backups + PITR enabled, one restore drill (docs/ops.md)                   | owner         |
| 3   | Sentry decision (Q20) and DSN; without it production errors are invisible                            | owner         |
| 4   | Prize flow: TZ 7.5 new-account check + winner approval queue (Q71), admin edit/revoke/redeem buttons | Claude (+Q71) |
| 5   | Load test (k6: 1 000 rooms x 50, 500 000 completions/h) and 2 M broadcast test on staging            | Claude/owner  |
| 6   | Custom domain + `WEB_BASE_URL`/`WEB_ORIGINS`/bot Mini App URL switched to it; `COOKIE_SECURE` check  | owner         |
| 7   | Staging environment separate from production                                                         | owner         |
| 8   | Real-Telegram manual pass in Uzbek (bot /start, Stories, referral, Mini App theme and BackButton)    | owner         |
| 9   | Admin: question editor form, role editor UI, Excel import/export                                     | Claude        |
| 10  | Script-level CSP (nonces), 3G / in-app-browser checks                                                | Claude        |
| 11  | CI is blocked by GitHub billing; local `pnpm verify` + Playwright is the only gate                   | owner         |
| 12  | Real ad network (Q13), sponsor document upload storage (Q61)                                         | owner         |

## Design (not blocking functionality)

Real illustrations (owner), Messages unread badge, locked-game states, admin charts (Q102), contrast and text-length audit.
