# Honest status audit — 2026-12-08

Legend: ✅ built and tested · 🟡 partial · ❌ not built · ⛔ blocked on the owner/lawyer/hosting.

## Functional scope (TZ 3.0)

| Area                                                                                          | State | What is missing                                                                                                                                                |
| --------------------------------------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity, guest → Telegram merge, bot                                                         | ✅    | Real-Telegram manual checks (bot `/start` in Uzbek, Story/referral fixes) are on the owner                                                                     |
| BIZ, Secret letters, cards, daily, streak/leagues, regions, seasons, milestone                | ✅    | Season recap is data + card only (no film, Q91); Ramadan/Hayit seasons are added yearly by an admin (Q90)                                                      |
| BLITZ, SO'Z TOP, duel, group challenge, DAVRA rooms, REAKSIYA, MEMORY, TAXMIN, external games | ✅    | Duel/room/daily for REAKSIYA and MEMORY (Q97); no push when a TAXMIN result is announced                                                                       |
| Prizes and vouchers (backend, admin, winner flow, anti-fraud)                                 | 🟡    | TZ 7.5 new-Telegram-account check and winner approval queue (Q71); admin edit/revoke/redeem buttons (API exists); prize-campaign rules and voucher terms pages |
| Sponsors, cabinet, price list, finance                                                        | 🟡    | M6.6 sponsor unlocks / branded skins / region sponsorship; M6.8 document and creative upload (file storage decision, Q61)                                      |
| Ads                                                                                           | 🟡    | Real web ad network (Q13) and the 10 % no-ads control group                                                                                                    |
| Admin panel                                                                                   | 🟡    | Question editor form, role editor UI, pagination controls, moderator queue polish, Excel import (Q44/Q65)                                                      |
| Analytics                                                                                     | 🟡    | Ads / prizes / finance / moderation / question-quality reports; Excel export; PostHog browser SDK                                                              |
| Notifications                                                                                 | 🟡    | The notification-bell UI shown in the mockups has no backend model (not in the TZ)                                                                             |
| Hardening                                                                                     | 🟡    | k6 load runs (1 000 rooms × 50, 500 000 completions/h), 2 M broadcast test, Sentry (Q20), PITR + restore drill, script-level CSP, 3G and in-app-browser checks |
| Legal                                                                                         | ⛔    | Lawyer's final terms/privacy/rules; data-retention periods                                                                                                     |
| CI                                                                                            | ⛔    | GitHub billing lock; local `pnpm verify` is the gate                                                                                                           |
| Railway                                                                                       | 🟡    | Deploys and the last migrations were not re-verified after the final builds                                                                                    |

## Visual design (spec v1.0 + mockups)

Done: tokens, Inter, Lucide, bottom nav, top bar with back, home hero/grid, BIZ question/result/share (podium, tiers), BLITZ ring timer, route illustrations (emoji placeholders), choice tiles, game result cards, admin/sponsor shell (sidebar, KPI, bars, tables), desktop widths.

Still to do:

- Real illustrations / 3D art (owner supplies later; emoji placeholders now).
- Secret letters: big envelope hero, "today's hint", mood of the mockup.
- Rooms: avatar row, countdown, live board; SO'Z TOP letter chips polish.
- Loading / empty / error / offline states per screen (spec 6).
- BIZ create: explicit preview step (spec 7).
- Admin: charts (line chart of activity), pagination, 2FA reauth UX; sponsor dashboard KPI cards (impressions/clicks/CTR).
- Locked states for level/friend-locked games; unread badge on Messages.
- 360 / 430 px and tablet checks; Telegram theme + BackButton integration; safe-area pass.
- Accessibility pass (contrast audit, focus order) and 3-language text-length check.
