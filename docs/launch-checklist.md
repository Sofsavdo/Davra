# Launch checklist — 2026-12-08

Verified from Railway (API, worker and web run on commit `ae52cb4`, no 5xx in recent web logs, Telegram webhook registered,
real Telegram Android traffic returns 200 on `/`, `/create`, `/letters`, `/regions`, `/legal/*`, `POST /auth/telegram`).
The public URL itself could not be probed from the build sandbox (proxy blocks it).

## Blockers (production is NOT ready until these are done)

| #   | Item                                                                                                                            | Who             |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | Final terms / privacy / contest rules from the lawyer; data-retention periods                                                   | owner/lawyer    |
| 2   | Railway Postgres automated backups + PITR enabled, one restore drill (docs/ops.md)                                              | owner           |
| 3   | Create the Sentry project and set `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` (code is done, DSN is the owner's)                     | owner           |
| 4   | ~~Prize flow: new-account check, winner approval queue, admin buttons~~ done (Q71); set `prizes.new_account_tg_id_above`        | done            |
| 5   | k6 scripts work (fixed in this pass); run `play.k6.js` and `rooms.k6.js` on staging; 2 M broadcast test still to do             | owner (staging) |
| 6   | Custom domain + `WEB_BASE_URL`/`WEB_ORIGINS`/bot Mini App URL switched to it; `COOKIE_SECURE` check                             | owner           |
| 7   | Staging environment separate from production                                                                                    | owner           |
| 8   | Real-Telegram manual pass in Uzbek (bot /start, Stories, referral, Mini App theme and BackButton)                               | owner           |
| 9   | ~~Admin: question editor, role editor, Excel import/export~~ done                                                               | done            |
| 10  | ~~CSP~~ done (script-src self; inline scripts remain because a nonce would make every page dynamic); 3G / in-app-browser checks | owner           |
| 11  | CI is blocked by GitHub billing; local `pnpm verify` + Playwright is the only gate                                              | owner           |
| 12  | Choose the real ad network and set `adnet.slot_url` (the impact report is built, Q13); mount a volume at `UPLOAD_DIR` (Q61)     | owner           |

## Design (not blocking functionality)

Real illustrations (owner), Messages unread badge, locked-game states, admin charts (Q102), contrast and text-length audit.
