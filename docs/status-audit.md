# Honest status audit — 2026-12-08

Legend: ✅ built and tested · 🟡 partial · ❌ not built · ⛔ blocked on the owner/lawyer/hosting.

## Functional scope (TZ 3.0)

| Area                                                                                                             | State | What is missing                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity, guest → Telegram merge, bot                                                                            | ✅    | Real-Telegram manual checks (bot `/start` in Uzbek, Story/referral fixes) are on the owner                                                                                         |
| BIZ, Secret letters, cards, daily, streak/leagues, regions, seasons, milestone                                   | ✅    | Season recap is data + card only (no film, Q91); Ramadan/Hayit seasons are added yearly by an admin (Q90)                                                                          |
| BLITZ, SO'Z TOP, duel, group challenge, DAVRA rooms, MEMORY, TAXMIN, external games (REAKSIYA was removed, Q108) | ✅    | Duel/room/daily for MEMORY (Q97); no push when a TAXMIN result is announced                                                                                                        |
| Prizes and vouchers (backend, admin, winner flow, anti-fraud, Sellzen connector)                                 | 🟡    | Winner review queue and new-account check done (Q71); prize-campaign rules and voucher terms pages; admin edit/revoke buttons (API exists)                                         |
| Sponsors, cabinet, price list, finance                                                                           | 🟡    | File upload done (Q61); M6.6 sponsor unlocks / branded skins / region sponsorship still open                                                                                       |
| Ads                                                                                                              | 🟡    | Ad-network test group and `adimpact` report built (Q13); the owner still has to connect the real network (`adnet.slot_url`)                                                        |
| Admin panel                                                                                                      | ✅    | Audit done (docs/audit-admin-sellzen.md): alerts centre, reports, paging, role editor, question editor, sponsors section                                                           |
| Analytics                                                                                                        | ✅    | Reports + Excel export, PostHog forwarding; PostHog browser SDK intentionally not added (server-side forwarding only)                                                              |
| Notifications                                                                                                    | 🟡    | The notification-bell UI shown in the mockups has no backend model (not in the TZ)                                                                                                 |
| Hardening                                                                                                        | 🟡    | Done: Sentry, CSP, k6 smoke + play scripts, pool/transaction fix. Still open: k6 `rooms`/`play` on staging, 2 M broadcast test, PITR + restore drill, 3G and in-app-browser checks |
| Legal                                                                                                            | ⛔    | Lawyer's final terms/privacy/rules; data-retention periods                                                                                                                         |
| CI                                                                                                               | ⛔    | GitHub billing lock; local `pnpm verify` is the gate                                                                                                                               |
| Railway                                                                                                          | 🟡    | Deploys and the last migrations were not re-verified after the final builds                                                                                                        |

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
