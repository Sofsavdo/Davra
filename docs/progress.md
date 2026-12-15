# Progress

Newest first. Each entry: what was done, what is left, which TZ §13 criteria were closed.

## M12.1 — Design foundation (2026-12-08) 🟡 awaiting owner review

- Done: design tokens in `globals.css` (warm paper / deep teal brand, dark mode with the same hues, radius, shadow, focus ring, gold for scores),
  refined buttons, inputs, cards, headings, links, footer, reduced-motion support. Markup and behaviour untouched, so all e2e tests stay green.
- Left (needs the owner): choose the visual direction (palette, logo, illustration/motion style, sounds), then M12.2 apply per screen
  (home, quiz, games, cards, admin, sponsor) and M12.3 re-measure the performance budget.

## M11 — Hardening (2026-12-08) 🟡 partly done

- Done in code: M11.1 one 50-player DAVRA room end to end in `test/rooms.test.ts` (13.2 "DAVRA with 50 players", single room) and k6 scripts
  in `infra/load/` for 500 000 completions/h and 1 000 rooms × 50 (not run: k6 and a staging environment are needed).
  M11.2 baseline security headers: API (`nosniff`, `DENY` framing, no referrer, no `X-Powered-By`) and web (`nosniff`, referrer and permissions
  policy, HSTS in production, CSP `frame-ancestors` limited to Telegram clients and self, `base-uri`, `object-src`, `form-action`).
  M11.3 `GET /api/v1/metrics` (hand-written Prometheus text, token-protected, off by default), runbook `docs/ops.md` (alerts, DLQ, backups, restore drill).
  M11.4 measured first-screen JS: `/` 169 KB, `/start` 157 KB, `/blitz` 159 KB gzipped (budget < 200 KB, 13.1.1).
- Left: run the k6 scripts on staging; the 2 M-row broadcast load test; a script-level CSP (needs nonces after the design pass); Sentry (Q20);
  PITR and the restore drill (hosting account); full OWASP/Telegram security review pass with the owner; first-screen time on 3G and real
  Instagram/Telegram in-app browsers.
  M11.5 first cut: public `/legal/terms`, `/legal/privacy`, `/legal/rules` (uz/ru/en drafts that describe what the platform really does,
  marked as awaiting the lawyer; editable through the translations editor) and a footer link row on every page; consent is already
  recorded at sign-up (terms, age) and the ads consent is separate. Still to do: the lawyer's final texts, prize-campaign rules pages, voucher terms.
- TZ §13 criteria: 13.2 DAVRA 50 players — met for one room; 13.1.1 JS budget — met; the rest above are open.

## M10 — Analytics (2026-12-08) ✅ (first cut)

- Done: M10.1 event dictionary `docs/events.md` + typed names in `packages/shared`; M10.2 `analytics_events` (migration
  `20261208230000_analytics`, monthly partitions, worker job `analytics-partitions` creates the next 3 months for it and `share_events`),
  fire-and-forget `AnalyticsService.emit` (never breaks a request), optional PostHog forwarding by plain HTTP when `POSTHOG_API_KEY` is set
  (no new library), whitelisted browser endpoint `POST /analytics/events`, events `signup`, `app_open`, `game_started`, `game_completed`;
  M10.3 admin "Analitika" (`analytics.read`): North Star, K-factor daily/weekly, D1/D7/D30 retention, loop funnels from `share_events`,
  games, duel acceptance, room players; M10.4 (part) CSV export of the same numbers (`analytics.export`). Tests: `test/analytics.test.ts`.
- Left: PostHog browser SDK (not needed yet); source/platform split of DAU; ads, prizes, finance, moderation and question-quality reports
  and Excel export (M10.4 rest); 10% control group without ads (needs the ads placement switch); North Star ignores cards (Q100);
  streak distribution and league activity reports.
- TZ §13 criteria closed: 13.1.6 K-factor is on the dashboard (numbers appear as `app_open` data arrives).

## M9.5 — External games SDK (2026-12-08) ✅

- Done: `external_games` (migration `20261208220000_external_games`: https-only URL, code pattern, limits and licence-window CHECKs).
  Catalogue `GET /external-games`, launch `POST /external-games/:code/sessions` (sandboxed iframe URL with an opaque session id),
  provider callback `POST /external-games/:code/callback` verified with an **Ed25519 public key** (no stored secret): signed over
  game, session and score, idempotent, rate-limited, one answer for every kind of rejection. The engine got `completeTrusted` and a
  `trustedOnly` flag so a player's own session token can never finish a partner session. Score ceiling and shortest play are flagged
  as suspicious (no XP, out of rankings). A game is shown only while active and inside its licence window; the ad-rights record
  and a licence note are stored and audited. Web `/games`, `/games/:code` (iframe, origin-checked `davra:finished` hint, polling our
  own server for the outcome), admin block in "Kontent", uz/ru/en strings. Guide for partners: `docs/external-games-sdk.md`.
- Left: no content-security policy yet (M11 hardening: `frame-src` from the allowed origins); a game with several asset origins
  needs only the page origin today; commercial licences (GAMEE or others) still need signing before any game is added (Q99).
- TZ §13 criteria closed: none new.

## M9.4 — TAXMIN (2026-12-08) ✅

- Done: `prediction_events`, `prediction_options`, `prediction_picks` (migration `20261208210000_predictions`: status and XP CHECKs,
  a resolved event must name its winner, one pick per person and event). Admin (content permissions, audited): create an event
  with uz/ru/en titles, 2–6 options, a deadline and an XP reward; name the winning option; cancel. Resolving pays XP through the XP
  journal with one idempotency key per event and person, in batches, and a repeat of the same call finishes any grants a crash
  left undone. Public `GET /predictions` (viewer language, no login), `POST /predictions/:id/pick` (one unchangeable pick before
  the deadline); pick counts are hidden until the deadline so nobody just follows the crowd. Guest → Telegram merge keeps one pick per
  event. Web `/predictions`, an admin block in "Kontent", uz/ru/en strings, game switch `taxmin`.
- Left: no push notice when a result is announced (could reuse notifications, Q98); no sponsor-branded events.
- TZ §13 criteria closed: none new (no money, no stake, result set by an admin).

## M9.3 — REAKSIYA and MEMORY (2026-12-08) ✅

- Done: two engine games, no new tables. REAKSIYA: the server deals 5 random delays (1.2–4 s); the client measures each press with the
  event timestamp and submits `times` (null = false start, charged 1000 ms). Score = 1000 − average ms. Any press under 80 ms, or a
  round shorter than the dealt waits, is flagged (`too_fast` / `timing`): no XP, out of rankings. MEMORY: the server deals a
  16-card deck, the client submits the flips and the server replays them; score = 1000 − 5/s − 25 per wrong turn, 0 for an unfinished
  board, flips faster than 250 ms are flagged. Web `/reaction`, `/memory`, home links, result cards for both games, uz/ru/en,
  game switches `reaction` / `memory`. Tests: rules unit tests, `test/reaction-memory.test.ts`, `e2e/reaction-memory.spec.ts`.
- Left: duel/room/daily support for these two games (rooms list REAKSIYA in the TZ, built for BLITZ and SO'Z TOP only, Q97);
  the deck layout is sent to the client (needed to draw the board), so a bot could play perfectly — only the time floor limits it.
- TZ §13 criteria closed: none new.

## M9.2 — DAVRA live room (2026-12-08) ✅

- Done: `rooms` + `room_members` (migration `20261208200000_rooms`). REST for actions (`POST /rooms`, `GET /rooms/:code`,
  `join|leave|start|play`), Socket.IO namespace `/rooms` (path `/api/socket.io`, Redis adapter) for push only: the client emits
  `room:join {code, token}` and receives the `room:state` snapshot (members, state, scores, leaderboard, countdown `startsAt`).
  Owner starts (min 2 players, max `rooms.max_players`), a countdown runs, everybody plays the same pinned BLITZ / SO'Z TOP round
  and scores come from the engine on the server only. Web `/room` (open or enter a code) and `/room/:code` (lobby, countdown,
  play, live board, rejoin after a drop; polling every 4 s while the socket is down). uz/ru/en strings and error codes.
- Design notes: the room tick is a `setInterval` in the API process (not a worker job); no `room_events` table, the snapshot is
  recomputed from the DB (Q96).
- Left: DAVRA load test (50 players per room, 1000 rooms) — TZ 13.2 — deferred to M11; real Telegram share of a room link.
- TZ §13 criteria closed: none yet (load criterion open).

## M9.1 — Group challenge (2026-12-08) ✅

- Done: `group_challenges` + `group_challenge_members` (migration `20261208190000_group_challenges`: status/period CHECKs and a partial
  unique index, one running challenge per chat). `/challenge [blitz|words] [hours]` in a group (privacy mode stays on: only the
  command is read): the bot posts one card (game, deadline in Tashkent time, players, top 10) with a "Play" link that goes through
  the bot to a Mini App button. Everybody plays the same pinned questions once (`POST /group-challenges/:id/play`); the top 10 skips
  flagged plays and ranks ties by who finished first. Worker job `group-challenges` (every minute) edits a card only when the top
  changed and 30 s passed, a 429 ends the run, a removed bot cancels the challenge; at the deadline the card is closed, one final
  message with the next-challenge hint is sent (once), and a new challenge can start. Web `/g/:id` (look without login, name step
  for guests), uz/ru/en strings, bot texts, game switch `group_challenge` is live.
- Left: daily ranking refresh in groups beyond the card (the card is the ranking); XP for plays comes from the engine as for any game.
  Challenge game choice is BLITZ general/SO'Z TOP letters in the sender's language (Q95).
- TZ §13 criteria closed: 13.2.3 card edit rate (covered by `test/group-challenges.test.ts`).

## M6.9 — Optional Instagram follow offer (2026-12-08) ✅

- Done: `instagram_offers` (migration `20261208180000_instagram_offer`), setting `instagram.follow_url` (empty = off; only plain
  `https://instagram.com/...` links are accepted), `GET /instagram-offer`, `POST /instagram-offer/click`. Web only (not the Mini App):
  one step before the author's own content; "Continue" appears after the link is opened; nothing is rewarded; any failure skips
  it. Guest → Telegram merge keeps the "seen" mark. uz/ru/en strings. Tests: `test/instagram.test.ts`.
- Left: the owner sets the platform account link in the admin settings (Q94); sponsor-owned Instagram tasks are not built.
- TZ §13 criteria closed: none new (5.1 optional offer built).

## M8.11 — Milestone Story card (2026-12-08) ✅

- Done: `milestone_awards` (migration `20261208170000_milestones`, one award per milestone); worker job `milestones` (every 10 min)
  finds the Nth active account by sign-up time for each reached threshold (setting `milestones.thresholds`, default `1000000,3000000`),
  records it once and sends the `milestone_reached` bot message with a button. `GET /milestones/mine`, public `GET /milestones/:id`
  (public name only). Satori image `/card/milestone/:id/(story|preview)`, public page `/milestone/:id`, a home notice for the winner,
  Telegram Story button in the Mini App and a download link elsewhere. Guest → Telegram merge moves the award. uz/ru/en strings.
- Left: the owner must decide the exact counting rule if "player" should mean something other than an active account (Q93).
- TZ §13 criteria closed: none new (2.2 milestone card built; `test/milestones.test.ts`, `e2e/milestone.spec.ts`).

## M8.10 — Post to my channel (2026-12-08) ✅

- Done: `channel_posts` (migration `20261208160000_channel_posts`, status CHECK active/stopped/broken); `POST /channel-posts`
  (public `@name` only; author must be Telegram-verified and own a published quiz; the bot must be an admin that can post and edit;
  the author must be creator/admin of the channel; at most 3 live posts, setting `channel_posts.max_active_per_user`), `GET /channel-posts`,
  `DELETE /channel-posts/:id`. The post is plain text in the quiz language with a "start" button (`src=channel` link) showing friends
  answered and the top 3. Worker job `channel-posts` (every minute) edits a post only when the text changed and 30 s have passed,
  20 posts per run, a 429 ends the run, a removed bot/deleted message marks the post `broken`; posts stop after 30 days.
  Web: "Post to my channel" card on the author's quiz page, uz/ru/en strings and error codes.
- Left: no e2e (needs a real Telegram channel; covered by `test/channel-posts.test.ts` with a mocked Bot API); other objects than quizzes (BLITZ result, duel) can reuse the table (Q92).
- TZ §13 criteria closed: none new (2.1 loop built).

## M8.9 — Seasons: calendar, skins, recap (2026-12-08) ✅

- Done: seasons carry `names` (uz/ru/en), a `skin` (colours + elements), a `heroGame` and an `enabled` flag; user cards get `stats`
  (migration `20261208150000_seasons`, `recap` card kind). `GET /seasons/current` and `/seasons/calendar` are public and pick the
  running season by date (no deploy needed); `GET /seasons/:code/recap` reads friends answered, best friend, letters, plays and XP
  from the journals. Public quiz returns the season skin with one element per friend answer. Seasonal card templates show only
  while their season runs (`g_new_year*`, `g_navruz*`, always-on `g_birthday`, free `recap_default`). Seed: New Year, Navruz,
  exams, 1 September, Teachers' Day (the two BIZ-seeded rows get their presentation once, admin edits are never overwritten).
  Admin season DTO accepts names/skin/heroGame/enabled. Web: home season banner with the hero mechanic, skin strip in the friend's
  answer flow and the author flow, `/recap/[code]`, recap card image, uz/ru/en strings.
- Left: Ramadan and Hayit dates are added yearly by an admin (Q90); recap is data + card only, no video (Q91); the visual pass is M12.
- TZ §13 criteria closed: none new (2.3 calendar behaviour covered by `test/seasons.test.ts`, `e2e/seasons.spec.ts`).

## M8.8 — Card constructor (2026-12-08) ✅

- Done: `card_templates`, `user_cards`, `card_unlocks` (migration `20261208140000_cards`); 15 seeded templates (4 free greetings,
  3 free result cards, the rest open by level, invited friends, a streak reward, or a sponsor action - never money);
  `GET /cards/templates`, `POST /cards`, `GET /cards/:id` (public), `POST /cards/templates/:code/visit`, admin `PUT /admin/cards/templates/:code`
  (validated style + unlock rule, audited); greeting text passes the moderation filter; a result card takes the score from the
  server's own finished, non-flagged session of the same user; Satori image `/card/card/:id/(story|preview)`, public page `/c/:id`,
  builder `/cards`, "make a result card" button on BLITZ and SO'Z TOP results, uz/ru/en strings.
- Tests: `card-rules` unit, `cards.test.ts` (7), e2e `cards.spec.ts`.
- Fixes on the way: middleware matcher no longer swallows `/cards` (`card/`); card images draw no emoji (Satori would fetch Twemoji from a CDN).
- Decisions: Q88 (unlock rules, free set, result cards, links), Q89 (sponsor unlock = subscription or page visit; CPA billing of visits not counted yet).
- Left: seasonal free sets and branded templates arrive with M8.9 / M6.6; Telegram deep links for cards (web link used).

## M8.7 — Regions contest (2026-12-08) ✅

- Done: append-only `region_points` journal (trigger + CHECK) and `region_season_results` (migration `20261208130000_regions`);
  live ranking in Redis sorted sets (HyperLogLog player counts), rebuilt from the journal when missing, DB fallback if Redis is down;
  points from finished non-flagged plays (= the XP they earned) and created quizzes; per-person daily cap; monthly seasons closed
  lazily and by the hourly worker job; `GET /regions` (public, all 14 regions + abroad); web `/regions` with a region picker; settings
  `regions.points_per_quiz`, `regions.user_daily_cap`.
- Tests: `region-rules` unit, `regions.test.ts` (5), e2e `regions.spec.ts`.
- Decisions: Q86 (season = month, points rule, cap, no per-capita normalisation), Q87 (region sponsorship not built).
- Left: region sponsor format (TZ 5), winner announcement as a broadcast (admin action), letters/cards as point sources.

## M8.6 — Streak, weekly leagues, progress screen (2026-12-08) ✅

- Done: `streaks`, `streak_rewards`, `user_leagues`, `league_members`, `league_results` (migration
  `20261208120000_streaks_leagues`, CHECKs on tier and streak); streak rules (3/7/30 rewards, one free freeze per ISO week);
  leagues (groups of 30 by tier, joined on the first XP of the week, closed lazily and by an hourly worker job, top 5 move up);
  `GET /progress` (level + XP, streak, league); web `/progress` + home button; bot messages `streak_reward`,
  `streak_burning` (19:00 Tashkent job), `league_promoted` in uz/ru/en; guest -> Telegram merge handlers for both.
- Tests: `streak-rules`, `league-rules` units, `progress.test.ts` (5: streak, flagged play, freeze, groups of 30 + closing, reminders), e2e `progress.spec.ts`.
- Decisions: Q83 (what counts as an active day), Q84 (promotion in small groups, prizes for places), Q85 (sponsor-branded leagues).
- Left: prizes for league places (needs the campaign setup, reads `league_results`), sponsor branding of a league.
- Plan: new M12 "visual design pass" (design agent/skill/plugin) added after M11; the UI stays plain until then.

## M8.5 — Daily challenge (2026-12-08) ✅

- Done: `daily_challenges` / `daily_plays` (migration `20261208110000_daily_challenge`), `GET /daily`, `POST /daily/:game/play`,
  web page `/daily` + home button, uz/ru/en strings. Same 5 BLITZ questions and one SO'Z TOP puzzle for everybody
  per Tashkent day and language; one attempt per part; daily ranking (public names, non-suspicious plays only).
- Tests: `daily-rules` unit, `daily.test.ts` (4), e2e `daily.spec.ts`. BLITZ now accepts a short pinned set.
- Decisions: Q82. TZ §13: daily challenge criterion checked (streak counting arrives with M8.6).
- Left: streak, leagues and levels (M8.6) will read `daily_plays`.

## M8.4 — Async duel and rematch (2026-12-08) ✅

- Done: `Duel`/`DuelPlay` tables (migration `20261208100000_duels`), the game engine can pin a question set
  (`ctx.fixed`, server-only), duel rules + service + controller (`/duels`), `duel_result` and `duel_rematch`
  notifications, bot `/start` routing, web page `/d/[publicId]`, "challenge a friend" buttons after BLITZ and SO'Z TOP.
- Tests: `duel-rules` unit, `duels.test.ts` (4), e2e `duel.spec.ts` (friend opens the link without login).
- Decisions: Q81. TZ §13: duel + rematch criteria checked.
- Left: duels for the daily challenge arrive with M8.5.

## M8.3 — SO'Z TOP (2026-12-08) ✅

- Two modes on the game engine (`word_top`): **letters** (6-7 letter seed word shuffled; the player builds words of 3+ letters from them; 10 points per letter above two, +50 for the full word; each word once; the server checks every word against the dictionary) and **translate** (4 options, reuses the BLITZ scoring: speed bonus, < 300 ms flag).
- The word list and the seed never reach the client; a round needs at least 3 buildable words besides the seed, otherwise `WORD_NOT_ENOUGH` (Uzbek dictionary is thin until content arrives, Q80).
- Tables `word_bank` (normalized words, o‘/g‘ apostrophes removed) and `word_pairs` (CHECKs: length matches, no same-language pair), migration `20261208090000_word_top`.
- Admin: `GET /admin/words/stats`, `POST /admin/words/import` (CSV, `dryRun`, header `lang,word` or `from_lang,word,to_lang,translation`, whole-file rejection, audited).
- Web: `/word-top`, home link, shared `QuizRound` component now also used by BLITZ; strings in uz/ru/en.
- Tests: rules (4), integration (9), e2e (2). e2e total 21.

## Fix — Instagram Story and invite links (2026-12-08) ✅

Reported by the owner from real use:

- In the Mini App the "Instagram Story" button opened Telegram's Story editor. Now Instagram Story is always the Instagram flow (link copied, picture saved with `downloadFile`, Instagram's Story editor opened) and Telegram Story is a separate button in the Mini App.
- An invite link opened a fresh app instead of the inviter's questions. Cause: the `t.me/<bot>/<app>?startapp=` form needs a Mini App short name registered in BotFather; without it Telegram opens the app with no payload. Share links now use `t.me/<bot>?start=<payload>`; the bot answers with a button that opens `/q/<id>?ref&src` (or `/l/<id>` for a letter box, which used to fall through to the welcome message). Inline-mode results use the same form.

## M8.2 — BLITZ QUIZ (2026-12-08) ✅

- Game on the shared engine: 60 s round (admin `durationSec` can change it), 10 points per correct answer + speed bonus up to 10 (fades over 5 s), wrong answers score nothing. The key stays in `game_sessions.private_state`; the client gets questions and options only.
- Anti-cheat (TZ 7.4): an answer under 300 ms or times that exceed the server-measured round flag the play -> no XP, out of rankings.
- Question bank `blitz_questions` (migration `20261208080000_blitz`, CHECKs: 4 options, key 0-3, CEFR level). Categories: general, english, cefr, ielts, logic, russian. Seed: 90 starter questions (general, logic, English basics, uz/ru/en); the rest is content work (Q78).
- Admin: `GET /admin/blitz/stats`, `POST /admin/blitz/import` (CSV, `dryRun`, whole-file rejection on any bad line, audited).
- Web: `/blitz` (category -> round -> result), link on the home page, strings in uz/ru/en, error codes translated.
- Tests: scoring unit tests (5), integration (8), e2e (1). API 292, e2e 19.
- Not yet: duel/daily challenge use this game (M8.4, M8.5); rankings by `suspicious=false` come with M8.6/M8.7.

## TZ audit pass (2026-12-08) ✅

Whole `docs/tz.md` re-read against the code and the plan.

- **Matches the TZ:** guest-first with no gate before the first answer; server-only scoring and XP; HMAC `initData`; Telegram-only prizes; voucher assignment (`SKIP LOCKED`, idempotency, CHECK >= 0); append-only journals; moderation on all user text; sponsor aggregates only; 25 msg/s and 30 s card edits; 3-language strings; multi-sponsor modules.
- **Fixed now:** TZ 7.5 per-device answer limit (a non-Telegram device may answer one quiz `fraud.device_answers_per_quiz` times, default 3, then `TELEGRAM_REQUIRED`; the first answers are never gated). TZ 2.2 home social proof (`GET /api/v1/stats/public`, cached 60 s, names only, plus a home-page block in uz/ru/en).
- **Logged, not built (no TZ conflict, planned or decided):** milestone cards and the Instagram-follow offer (Q76), voucher state naming (Q77), new Telegram account check and winner approval (Q71), Excel import (Q65). Everything else missing (sponsor tasks, streak, leagues, duels, rooms, group challenge, templates, skins) is in M8-M9 of the plan.
- Tests: API 279, web 9, shared 12.

## Closing pass: leftovers of M6/M7 (2026-12-08) ✅

- M6.7 web ad network (provider-agnostic): admin settings `adnet.slot_url` (https iframe page, empty = off) and `adnet.control_percent` (10); the slot fills only the three allowed moments (page open, friend's result, author back on their quiz), only on the Web (never inside Telegram), only when no sponsor ad was served; stable per-visitor control group; `ad_network_stats` counts network vs control views; admin API `GET /admin/ad-network/stats`; the iframe is sandboxed without `allow-same-origin`. Migration `20261208070000_ad_network`.
- Prizes admin UI completed: edit prize, voucher list by status (no codes), mark used, revoke with reason + 2FA.
- Sponsor cabinet "My prizes": stock, assigned, claimed, used, expired, out-of-stock flag - counts only (no codes, no people).
- Home page link "My prizes" for Telegram-verified users.
- Found and fixed by tests: a missing translation key (`admin.prizes.save`), a stale voucher list after import, e2e reset that failed once a prize existed. New web test `used-keys.test.ts` checks that every static `t('key')` in components exists in the dictionary.
- Tests: API 276, web 9, e2e 18.
- Still open on purpose (needs a decision or later milestone): M6.6 sponsor unlocks / branded skin / region sponsorship (need M8.8-M8.9, M8.7); M6.8 sponsor document upload (Q61, storage); real ad network provider (Q13); TZ 7.5 new-account check and winner approval (Q71); Excel import (Q65).

## M8.1 — Game Engine (2026-12-08) ✅

- Done (TZ 4.8, 7.4, 2.3):
  - Shared flow for every game: `POST /games/:code/sessions` (session + HMAC-signed token + public state; the answer key stays in `private_state`), `POST /games/sessions/:id/complete` (token check, server timing, game's own scoring, XP, stored result), `GET /me/xp`.
  - A game plugs in with a `GameDefinition` (`start`, `score`, optional `minDurationMs`) registered in `GameRegistry`; admin game config (enabled, XP reward, daily attempt limit, round length) is honoured.
  - Idempotent completion: the session row is locked, a repeat or 8 parallel calls give one result and one XP row (`game:<sessionId>` key). Expired sessions are marked and refused (410).
  - Anti-cheat: flagged plays (`too_fast`, game-specific flags) are `suspicious`: no XP, out of rankings.
  - XP: append-only `xp_transactions` (trigger), materialized `user_levels` (CHECK >= 0), level curve with an admin step `xp.level_base`; guest -> Telegram merge keeps the larger XP with compensating journal rows and moves play history.
  - Migration `20261208060000_game_engine`.
- Tests: API 270+ (engine 10 integration incl. client cannot inflate score/XP, forged/foreign tokens, parallel completion, expiry, attempt limit, level steps, merge; level curve 3 unit).
- Left: no game is registered yet (BLITZ is M8.2); `game_events` analytics table and partitions come with M10; rankings must filter `suspicious = false`.
- TZ section 13: 13.2.5 closed at engine level.

## Cleanup pass after M7 (2026-12-08) ✅

- Railway checked: all three services SUCCESS on `a64c3f1`; the API log shows 14 migrations found, none pending.
- `pnpm verify` + `.githooks/pre-push`: format, lint, typecheck and tests must pass before a push (a lint-failing commit slipped through earlier).
- Admin `sections.tsx` (1 450 lines) split into `views/<section>.tsx`; `sections.tsx` is now only the router.
- Prizes e2e (create prize, CSV import with a second 2FA code, duplicate counting) with a seeded e2e staff admin.
- Secrets: `common/secret-box.ts` derives the key from the pepper AND a purpose (`admin-totp-secret`, `voucher-code`, `prize-webhook-secret`); old values stay readable via a legacy fallback.
- Prize anti-fraud: `assess` (read-only verdict) separated from `enforce` (records "suspicious"); device and IP clusters are one grouped query each instead of a loop.
- Tests: API 259, web 8, e2e 18.

## M7d — Prize and referral anti-fraud (2026-12-08) ✅

- Done (M7.8, TZ 7.5):
  - `PrizeFraudService`: refuses merged profiles and live `prizes`/`suspicious` restrictions; too many accounts on one device or behind one IP (admin settings `prizes.max_accounts_per_device` 3, `prizes.max_accounts_per_ip` 8) mark the account "suspicious" (a restriction an admin can lift) and stop prizes; per-sponsor cap per period (`prizes.sponsor_period_cap` 1 per `prizes.sponsor_period_days` 30). A repeat of an already-made award skips the checks.
  - `ReferralService`: an invite counts only for a Telegram-verified, active, non-suspicious person who played on at least `referral.min_active_days` (2) different days; `qualifiedCount(inviter)`.
- Tests: API 255 (anti-fraud 4: device cluster, IP cluster, sponsor cap, referral qualification).
- Left (TZ 7.5): extra check for very new Telegram accounts and moderator approval of high-value winners (need an ID-age table and a winners review queue, Q71); "3 answers per device then require Telegram" for quizzes is not part of prizes and stays with M2 follow-ups; referral qualification counts quiz answers until M8.1 provides real plays.
- M7 is complete except the items above.

## M7c — Winner flow, claim window, expiry, redemption (2026-12-08) ✅

- Done (M7.5, M7.6, M7.7, TZ 6.2, 6.3, 6.7):
  - `PrizeAwardService.award`: anti-fraud first line (merged profile or live restriction -> `PRIZE_NOT_ELIGIBLE`), assignment, bot message `prize_won` (priority "prize", no daily cap), idempotent.
  - 7-day claim window (`claim_by`): "Claim" = reveal; after the window the code is refused (`CLAIM_WINDOW_CLOSED`) and a 10-minute job returns the voucher to stock (journal event, same idempotency key can win again).
  - Expiry job: assigned/claimed vouchers past validity become `expired` (not returned to stock); one reminder 3 days before the end (`prize_expiring`).
  - Redemption: sponsor webhook `POST /webhooks/prizes/:prizeId/redeemed` (HMAC-SHA256 of the code with a per-prize secret issued by admin with 2FA, stored encrypted) and admin manual mark; only a claimed voucher can be redeemed; idempotent.
  - Activation link: prize `deepLinkTemplate` (`https://…{code}…`, validated) -> "Activate the gift" button next to the code; Sellzen is one config row.
  - Web: `/prizes` page (list, claim, code, copy, activate); admin: webhook secret button; uz/ru/en strings; migration `20261208050000_claims`.
- Tests: API 251 (winner flow 6 integration + deep-link 2 unit), web 8, e2e 17.
- Left: M7.8 referral qualification and device/IP/new-account anti-fraud; sponsor-facing redemption list (aggregates only) comes with M10; admin buttons for edit/revoke/redeem in the UI (API exists).
- TZ section 13: 13.3.6 (validity per prize type) and 13.3.7 closed at backend level.

## M7b — Prizes admin panel (2026-12-08) ✅

- Done (TZ 8.2.9): "Prizes" section (permission `prizes.read`): list with stock, create prize, confirm today's daily limit, CSV import with the 2FA code; uz/ru/en strings.
- Tests: lint, typecheck, API 243, web 8, e2e 17 pass.
- Left: M7.5 winner flow and 7-day claim, M7.6 deep-link adapter, M7.7 expiry reminders, M7.8 referral qualification.

## M7a — Prizes and vouchers backend (2026-12-08) ✅

- Done (M7.1–M7.4, TZ 6):
  - Schema: `prizes`, `prize_inventory` (CHECK `0 <= remaining <= total`), `voucher_batches`, `vouchers` (code AES-256-GCM encrypted, keyed hash for duplicates, idempotency key unique), append-only `voucher_events` (trigger), `prize_daily_limits`; migration `20261208040000_prizes`.
  - CSV import (admin, `vouchers.import`, 2FA, audited): duplicates in file and in DB rejected and counted, invalid rows counted, max 50 000 rows.
  - Assignment: one transaction, daily-limit check under the prize row lock, stock counter then `FOR UPDATE SKIP LOCKED`, idempotent replay; guests / non-Telegram users refused (13.3.7); out-of-stock raises one security audit row per day.
  - Daily limit per prize type: auto `min(active x k, stock / days left, max)` raised to the minimum but never above stock (stored once per day) or manual (0 until an admin confirms a number).
  - User API: `GET /me/prizes` (no codes), `POST /me/prizes/:id/reveal` (owner only, assigned -> delivered). Admin: prize list/detail/create/update, daily-limit confirm, revoke.
- Tests: API 243 (prizes integration 10: import, 2FA + permission, guest refusal, idempotency, reveal ownership, 1 000 parallel assignments over 100 codes - no code twice, stock never negative, one out-of-stock alert; DB CHECK and append-only; per-prize daily limits; auto mode; revoke; user API) + 4 unit tests for the limit formula.
- Fix found by the load test: the out-of-stock alert must run after the transaction, otherwise 900 waiting callers exhaust the connection pool.
- Left: admin Prizes UI; M7.5 winner flow and claim window; M7.6 validity/deep-link adapter; M7.7 expiry reminders; M7.8 referral qualification.
- TZ section 13 criteria closed: 13.3.4, 13.3.5, 13.3.7 (backend level).

## M6f — Finance (2026-12-08) ✅

- Done (M6.9, TZ 5.3 step 6, 8.2.10):
  - `invoices` (numbered `INV-<year>-<6 digits>` from a DB sequence, one live invoice per campaign, CHECK amount > 0) and `payments` — an append-only journal (DB trigger) of manual payments; migration `20261208030000_finance`.
  - Admin API `/admin/finance`: issue / cancel invoice, record payment (2FA, audited, idempotency key, row lock so two payments cannot overpay), partial payments; the last payment marks the invoice paid and the campaign paid (it can then start); debt and overdue per sponsor, revenue per campaign with paid-broadcast Star cost, CSV export of invoices and payments.
  - Sponsor cabinet: "Invoices" tab (own invoices, balance, overdue), scoped to the sponsor.
  - Admin panel "Finance" section and cabinet tab in uz/ru/en.
- Tests: API 229 (finance integration 8: numbering, 2FA, overpayment, idempotency, concurrent payments, append-only trigger, cancel rules, debt/overdue/CSV, sponsor scope and role checks).
- TZ §13: 13.3.1 (payment → campaign starts) is covered end to end through the API.
- M6 left: M6.7 web ad network (+ control group), sponsor documents upload (Q61), unlocks/skins/regions (after M7+).

## M6e — Sponsor cabinet UI (2026-12-08) ✅

- Done (M6.8, TZ 5.3, 8.3):
  - `/sponsor` page reusing the staff login (password + mandatory 2FA): overview (account status, campaigns by status with amounts), orders (list, submit for review, per-campaign report for gate and ad slot) and new order with a live server-side price quote from the price list. Aggregates only.
  - The admin session cookie path is now `/api/v1` (was `/api/v1/admin`), otherwise the browser never sent it to `/api/v1/cabinet`; found by the new e2e test. Mutations still need the CSRF header and every endpoint its permission.
  - Strings in uz/ru/en (`admin.sponsor`), cabinet error codes translated.
- Tests: API 221, e2e 17 (new `sponsor.spec.ts`: login with 2FA, quote 100 000 UZS for 5 000 impressions, save draft, submit; cabinet nav hides admin sections).
- TZ §13: 13.3.1 (order → approval flow) now has a sponsor-side UI test; 13.4.1 stays covered by the API cross-sponsor tests.
- Left in M6: documents upload, creative asset upload (deferred, needs file storage decision), M6.7 web ad network, M6.9 finance.

## M6d — Ad slots (2026-12-08) ✅

- Done (M6.6, part 1; TZ 5, 5.5):
  - `ad_stats` (daily impressions/clicks per campaign, aggregates only; migration `20261208020000_ad_slots`).
  - Public `GET /ads/slot` (no login, rate-limited): least-delivered running `ad_slot` campaign first, audience language filter, at most 2 ads per session (Redis), the campaign finishes itself when the ordered impressions are delivered; `GET /ads/c/:id` counts one click per visitor per minute and redirects to the sponsor link (https only).
  - Reports: `GET /cabinet/campaigns/:id/ad-report`, `GET /admin/campaigns/:id/ad-report` (impressions, clicks, CTR, daily series).
  - Web: `AdSlot` on the home page, always labelled "Advertisement" (uz/ru/en); any failure renders nothing.
- Tests: API 221 (ads integration 6).
- Left in M6.6: sponsor unlocks (CPA) need the card constructor (4.3), branded skin/test/result card and region sponsorship need seasons and regions (M7+); they stay on the plan until those exist. Then M6.7 web ad network, M6.8 cabinet UI, M6.9 finance.

## M6c — Broadcast center (2026-12-08) ✅

- Done (M6.5, TZ 5.2):
  - `broadcasts` / `broadcast_deliveries` (migration `20261208010000_broadcasts`); segments by language, region, age group and activity (7/30 days); audience built with one `INSERT … SELECT`.
  - Sending: BullMQ `broadcast` queue, one tick per second claims at most 25 rows (`FOR UPDATE SKIP LOCKED`, at-most-once `sending` state), `retry_after` pauses the whole bot, 403 → blocked + bot-unreachable.
  - Frequency: one ad per user per 7 days (checked when the audience is built and again at send time); every message is labelled "Advertisement" and carries a "Turn off ads" button (saved on `user_settings`, consent journal row); click tracking through `/api/v1/r/:id`.
  - Paid mode: setting `broadcast.paid_mode` (off by default) + `broadcast.paid_rate_per_sec`; messages above 30/s are counted (0.1 Star each) in the report.
  - Admin: `/admin/broadcasts` (create/edit draft, audience preview, start with 2FA, pause/resume/cancel, report), all audited; admin panel "Broadcasts" section in uz/ru/en.
- Tests: API 215 (broadcast integration 12, including a 5 000-user simulation: ≤ 25/s, no duplicates, 201 ticks).
- TZ §13: 13.3.3 — rate limit, weekly cap, 403/429 handling are tested; the 2 M-row run itself is a k6 load test in M11 (at 25/s it takes ≈ 22 h by design).
- Left in M6: ad slots/CPA unlocks/skins (M6.6/6.7), cabinet UI (M6.8), finance (M6.9).

## M6b — Channel gate (2026-12-08) ✅

- Done:
  - M6.3/6.4 (TZ 5.1) `channel_subscriptions`, `GateService` (`getChatMember` cached 30 min, join request for closed channels counts as passed, technical failure → `skipped`, never billed), `GET /gate/status`, `POST /gate/check`; enforced on quiz creation only for the Mini App (`X-Davra-Surface: miniapp`), never before a friend's first answer.
  - Worker `gate-recheck` (every 15 min): 24 h / 7 d re-checks, net subscribers, campaign auto-finishes when the quantity is reached; abandonment alert (>20% of ≥50) as a security audit row.
  - Reports: `GET /cabinet/campaigns/:id/gate-report`, `GET /admin/campaigns/:id/gate-report`.
  - Web: `GateStep` card in the create flow (open channel, check), strings in uz/ru/en, `GATE_REQUIRED` error text; fail-open on any error.
- Tests: API 203 (gate integration 10).
- TZ §13: 13.3.2 and 13.1.2 covered on the API side (fail-open, no gate for friend-link visitors).
- Left in M6: broadcast center (M6.5), ad slots/unlocks/skins (M6.6/6.7), cabinet UI (M6.8), finance (M6.9).

## Fix — default language (2026-12-08)

- Bug: bot and site showed Russian because Telegram's `language_code` / the browser language decided the language. Now Uzbek is the default for everyone (Q52); site switcher and bot `/lang` let people choose and the choice is saved on the profile; bot links open the site in the saved language. A data migration reset existing users to Uzbek.

## M6a — Sponsors, cabinet API, price list, campaigns (2026-12-07) ✅

- Done:
  - M6.1 `sponsors` (TZ 5.4 profile, application form → pending → approve/reject/suspend), sponsor cabinet users (`admin_users.sponsor_id`, roles `sponsor_manager`/`sponsor_viewer`, creation needs 2FA), cabinet scope enforced by session (`SPONSOR_SCOPE_REQUIRED`, 404 on foreign ids).
  - M6.2 price list (`price_items`, admin-editable, audited), campaigns for all 10 formats with a state machine (draft → submitted → returned/approved/rejected → active ↔ paused → finished), append-only `campaign_events`, auto-quote, admin decide (note required for return/reject, optional price override), `mark-paid`, worker tick every 5 min for auto start/finish.
  - Bot: webhook and `/start` command menu are registered on start-up (webhook mode); confirmed in production logs.
- Tests: API 192 (sponsors integration 6, pricing 3, state machine 3, bot setup 3).
- TZ §13: 13.4.1 (no cross-sponsor access, tested), 13.3.1 started (order → approve → auto start/finish is tested; sponsor UI e2e is M6.8).
- Left in M6: channel gate (M6.3/6.4), broadcast center (M6.5), ad slots/unlocks/skins (M6.6/6.7), cabinet UI (M6.8), finance (M6.9).

## M5 — Admin panel core (2026-12-07) ✅

- Done:
  - M5.1 Staff accounts: scrypt passwords, mandatory TOTP 2FA (secret encrypted AES-256-GCM, single-use time steps), two-step login with Redis challenge, lockout, httpOnly cookie sessions with idle/absolute expiry, forced password change for the bootstrap Super Admin (`ADMIN_BOOTSTRAP_EMAIL`/`ADMIN_BOOTSTRAP_PASSWORD`, seeded once).
  - M5.2 RBAC: 33 permission codes, 5 built-in roles (Super Admin, Campaign Manager, Prize Manager, Moderator, Analyst), custom roles and multiple roles per admin without code changes; critical actions require a fresh 2FA code (`X-Admin-Totp`); CSRF header on mutations.
  - M5.3 Audit: append-only `audit_logs` (DB trigger) with before/after and secret redaction; security events and login history.
  - M5.4 Users: search, card, status/block (reauth), letter restrictions, export/erasure data requests (user side `POST /me/data-requests`).
  - M5.5 Moderation: report queue, letter and quiz decisions (block author needs reauth), word-filter dictionary.
  - M5.6 Content: question bank (list/create/update, CSV export/import with dry run), seasons, game switches (`GAME_DISABLED` is enforced by the API immediately), platform settings registry (letter limit, auto-hide threshold, restriction days), translation overrides (public `GET /i18n/:lang`; the web merges them).
  - M5.7 Dashboard with aggregates only (no personal data).
  - M5.8 `/admin` UI in the web app (uz/ru/en): sign-in, 2FA enrolment, forced password change, permission-filtered sections (dashboard, users, moderation, content, settings + translations, staff/roles, audit).
- Tests: API 177 (admin 14 + admin-features 12 integration, csv, password), web 8 unit + 16 e2e (admin sign-in/enrolment/password change/nav, wrong password).
- TZ §13 criteria closed: 13.4.1 (role permissions enforced, tested per role), 13.4.2 (audit with before/after, immutable), 13.2.1 (game on/off takes effect at once).
- Left / follow-ups: sponsor role and cabinet (M6, Q47); Excel import (Q44); erasure semantics (Q43, lawyer); admin UI is functional but minimal (no pagination controls, no question editor form, no role editor UI yet — the API supports them).
- Deploy: set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` on the `api` service before the first deploy that seeds; change the password at first sign-in.

## M4 — Secret letters and moderation (2026-12-07) ✅

- Done:
  - M4.1 Letter box per user, public write screen `/l/<publicId>` straight from the link (no login before composing; name asked on send), share events and startapp kind `l`.
  - M4.2 Unlock rules: every Sunday 09:00, chosen date, 3 friends played, birthday (Tashkent time); locked letters show only the words revealed so far (one per full day); daily 10:00 reminder job (`letters-daily`).
  - M4.3 Moderation: word filter (profanity, links, phones, spam, admin-editable `word_filters`), classifier interface + stub, held letters, report (6 reasons) with auto-hide at 3 distinct reporters for letters and quizzes, block (user and via anonymous letter), 30-day letter restriction, append-only `moderation_actions`.
  - M4.4 Web: `/l/[publicId]`, `/letters` (settings, inbox, report/block/remove), report/block on the quiz intro, uz/ru/en strings and error codes.
- Tests: api 14 letters integration + 2 filter unit; web e2e 2 letters (+12 earlier).
- TZ §13 criteria closed: 13.2.2 (letters unlock by condition), 13.4.3 (filter, report, block flow; moderator UI comes in M5).
- Open: Q40–Q42 (limits, birthday storage, filtered mode; classifier provider Q12).
- Left: moderator queue UI and word-filter admin (M5).

## M3 — Bot (2026-12-07) ✅

- Done:
  - M3.1 grammY bot module; webhook `POST /api/v1/webhooks/telegram` checks `X-Telegram-Bot-Api-Secret-Token`
    (forged updates → 401 before parsing); polling for local development; `bot:set-webhook` script.
  - M3.2 `/start` routing: plain start (Mini App button), `link_<token>` (confirms the web → Telegram link),
    `create`, share payloads (`t_<quiz>_<ref>_<src>` → quiz with ref/src; other kinds open the Mini App).
    `/start` marks the user reachable again after a block.
  - M3.3 Inline mode: `@bot` offers the sender's own published tests (ref = sender) or a test by public id,
    plus a "Create a test" button.
  - M3.4 `my_chat_member`: groups/channels tracked in `bot_chats`; privacy mode stays on (groups get a t.me
    link, not a web_app button); a private "kicked" marks the user unreachable.
  - M3.5 Notification outbox + BullMQ queue with priorities, 25/s global limiter, 1/s per chat, daily caps
    (answers: 5/day then one digest at 20:00 Tashkent; other service kinds: 2/day), worker entrypoint.
  - M3.6 403 → `bot_blocked_at`, pending/batched messages skipped, new ones not queued; 429 → whole queue
    paused for `retry_after`.
  - M2.10 done: the author is notified about every new answer. Web: "Get notified in Telegram" on the share
    screen; Mini App: `requestWriteAccess` once, reported to `POST /me/telegram/write-access`.
  - Nightly question-quality job scheduled in the worker (03:10 Tashkent).
  - Bot texts in uz/ru/en with a key/placeholder parity test.
- Tests: api 121 (incl. 13 bot/notification integration through the webhook with a fake Bot API, a real BullMQ
  worker test, policy tests with a fake clock), web 6 unit + 12 e2e.
- Left / notes:
  - BotFather setup is an owner task: Mini App short name (`TELEGRAM_MINI_APP_NAME`), inline mode on, privacy
    mode on, domain for the Login Widget (Q9). Webhook registered with `bot:set-webhook` after deploy.
  - Paid broadcast mode (Q17) and mass broadcast are M7; voucher delivery M8.
  - New questions Q38, Q39.
- TZ §13 criteria closed: none fully new (13.3.3 broadcast is M7); groundwork for 13.3.3 (25/s, `retry_after`).

## M2 — BIZ end-to-end (2026-12-07) ✅

- Done:
  - M2.1 Schema: seasons, question_bank (emoji options, quality counters), quizzes, quiz_questions, quiz_answers,
    share_events (monthly range partitions); CHECKs on counts and choices; users get a 10-char `public_id`.
  - M2.2 Question selection: 20% seasonal (min 2), the rest round-robin over the 6 daily sections (Q1);
    "another question" from the same section; retired questions are never offered.
  - M2.3 Create API: draft → author picks (stored server-side) → publish; age group and terms consent are asked
    before creating own content only (Q31, Q32). Contract test: correct answers never appear in public responses.
  - M2.4 Friend API: public quiz page (no login, optional auth), one attempt, server scoring, rank (ties by time,
    Q3), podium + full leaderboard; author cannot answer own quiz; author may change answers (friends are
    rescored in one transaction) or delete (soft).
  - M2.5 Friend tiers 3/10/25 with "k more friends" on the share screen and in "My tests".
  - M2.6 Quality metrics (hit rate vs. baseline, 70% single option, 33–60% band) + retirement service (Q2).
  - M2.7 Share links (web `ref`/`src`, Mini App `startapp` codec) + `share_events` (open, share/story clicks,
    create, publish, answer with ref/src).
  - M2.8 Story 1080×1920 and preview 1200×630 PNG cards (next/og = Satori + resvg), `og:image` on quiz pages.
  - M2.9 Web/Mini App screens: create (name → count → age → one tap per question with seasonal skin → share),
    answer (intro → questions → name → result ladder → leaderboard → "now create yours"), author view (share,
    results, change answers, delete with warnings), Instagram Story flow (copy link + 3 s guide + share sheet),
    Telegram `shareToStory`, Mini App `startapp` routing.
  - M2.11 Seed: 36 questions × uz/ru/en (6 New Year + 6 Navro‘z seasonal, 4 per daily section).
- Tests: api 99 (incl. 15 BIZ integration), shared 12, web 6 unit + 12 e2e (friend flow end-to-end in ≈ 4 s on a
  mobile viewport with an Instagram user agent; cards < 300 ms; Mini App startapp).
- Left / notes:
  - M2.10 author notifications move to M3 (needs the bot and the notification queue); marked `TODO(TZ 4.1)`.
  - The quality job is a service; nightly scheduling lands with the worker entrypoint (M3), the report in /admin (M5).
  - Friend page initial JS: 159 KB gzip (Q33 budget 200 KB).
  - Guest rate limit raised for CGNAT (Q35). New questions Q35–Q37.
  - Card font asset: Inter Bold (SIL OFL) in `apps/web/assets/fonts` with its licence.
- TZ §13 criteria closed: **13.1.1** (friend answers and creates own test without registration, e2e < 30 s),
  **13.1.2** (no gate or login before the first answer), **13.1.5** (Story and link PNG < 300 ms). Partly:
  **13.1.6** (ref/src recorded in share_events; the K-factor dashboard is M10), **13.2.5** (scores only on the
  server for BIZ).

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

## M12.2 (part 1) — design spec v1.0 applied (2026-12-08)

Tokens switched to the owner's spec (violet #5B4BE7, mint, amber, 52 px buttons/inputs, 16/12/20 radii, H1–H3 scale, 8 px pill progress, chips, sheet, hero card, game grid). Admin uses the dark theme (`.theme-dark`), sponsor stays light. New bottom navigation (Home, Rating, Create, Messages, Profile) on main tabs for signed-in users; home screen = hero + 2-column game grid. Strings added in uz/ru/en. Verify + 38 Playwright tests green. Remaining: BIZ question/result/letters screens, BLITZ/rooms visuals, admin sidebar layout, desktop breakpoints, illustrations.

## M12.2 (part 2) — Inter, Lucide, BIZ screens (2026-12-08)

Owner approved Inter (`@fontsource-variable/inter`) and Lucide icons (`lucide-react`) and emoji placeholders for art (Q101 resolved). BIZ create/answer: progress bar + counter, large 2×2 option cards, selected state, refresh icon on "another question"; result: trophy, plus icon on "create yours"; share: Camera/Share2 icons; bottom nav uses Lucide. verify + build + 38 Playwright green. Next: letters, BLITZ/SO'Z TOP, rooms, admin sidebar/KPI, sponsor dashboard, desktop breakpoints.

## M12.2 (part 3) — visual polish from real screenshots (2026-12-08)

Screenshots of the real app showed: underlined card links, vertically centred pages with big gaps, ugly season banner, native radios/selects, plain lists. Fixed: pages start at top with full width; app header (logo + avatar); pill language switcher; season banner softened over the card colour; proof chips; styled select/textarea/checkbox/radio/fieldset; lists as rows; no underline on card links. Next: Sirli maktublar envelope design, BLITZ timer ring, rooms, admin sidebar/KPI, sponsor dashboard, desktop.

## M12.2 (part 4) — BLITZ and letters visuals (2026-12-08)

BLITZ/SO'Z TOP round: ring timer, progress bar, four coloured answer rows. Letters: envelope/lock icons, dashed locked letters. verify + 38 e2e green.

## M12.2 (part 5) — season hero, podium, tier ladder (2026-12-08)

Home hero now follows the running season (skin gradient, name, hero game and recap links); podium on the leaderboard; Silver/Gold/Diamond chips on the share screen (new `share.tierLadder` string in uz/ru/en); `docs/design-gap.md` added. verify + build + 38 e2e green.

## M12.2 (part 6) — app shell, route art, admin/sponsor KPI (2026-12-08)

Top bar with back chevron + language switcher; route art band (emoji on gradient) per game route; admin sidebar shell with Lucide icons, header with avatar/2FA/logout; dashboard KPI cards (DAU/WAU/MAU, new users, Telegram share, activity, moderation, sources); sponsor KPI cards summed from ad/gate reports; room member rows with avatars and leaderboard rows; staircase tier ladder. Screenshots reviewed for mobile and desktop (see `docs/status-audit.md` for what is still open: envelope hero for letters, loading/empty/error states, BIZ preview step, admin charts/pagination, 360/430 px + tablet checks, real illustrations).

## M12.2 (part 7) — letters envelope hero, tip card, empty state (2026-12-08)

Letters inbox: gradient envelope hero with open/locked counts, "tip of the day" card, styled empty state (new `letters.heroCount/tipTitle/tip/emptyTitle` strings in uz/ru/en). verify + build + 38 e2e green.

## M12.2 (part 8) — error, 404 and loading states (2026-12-08)

Route error page with retry, 404 page, shimmer skeleton for every `aria-busy` loading block (reduced-motion aware); new `states.*` strings in uz/ru/en. verify + build + 39 e2e green. Still open: offline banner (string `states.offline` added, not wired), BIZ preview step, admin charts/pagination, 360/430/tablet checks.

## M12.2 (part 9) — offline banner, responsive review (2026-12-08)

Offline banner wired into the locale layout (`states.offline`). Screens reviewed at 360, 430, 820 (tablet) and 1280 px: home, letters, BLITZ pick, regions — no overflow, floating bottom nav on desktop. Letters empty state de-duplicated. BIZ "preview before publish" step deliberately NOT added: TZ 4.1 publishes right after the last author answer and a new step would change the flow and acceptance tests (kept as open design question). verify + build + e2e green.

## M12.2 (part 10) — admin table paging (2026-12-08)

`usePaged` + `Pager` (20 rows per page, prev/next, `admin.pager.*` in uz/ru/en) on the audit log and users tables. Admin line charts NOT built: the API exposes no time series, and adding one is a new backend feature the TZ does not specify (recorded as open). verify + build + 38 e2e green.

## M12.3 — product loop and clean home (TZ 4.1, 2.1) (2026-12-08)

Owner feedback: the home screen was crowded (13 game tiles of different sizes) and the core loop was invisible. Now:

- Home (signed in) = my test with the **live ranking of friends who know me best** (top 10, #1 highlighted, refreshes every 20 s, share button), **my place in each friend's ranking** (new `GET /api/v1/me/quizzes/answered`: author, score, rank, total), a slim season strip and one "All games" button.
- All games and extras moved to the new **O'yinlar** tab (`/play`), grouped as Quick games / With friends / Contests, same-size tiles. Bottom nav: Home, Games, Create, Messages, Profile.
- Social-proof chips only for guests. Strings in uz/ru/en; OpenAPI DTO `AnsweredQuizDto`; e2e extended (friend's rank on home, author's board shows the friend). verify + build + 38 e2e green.

## M12.4 — full user walk-through and fixes (2026-12-08)

A scripted user journey (guest A creates a test, friend B answers from an Instagram link, B creates their own, A answers B's, every game screen, 3 languages at 360 px) found: no overflow, no raw translation keys, no Cyrillic in EN, no unexpected 4xx (the NAME_REQUIRED / AGE_GROUP_REQUIRED 4xx are the designed negotiation steps). Fixed: unknown URLs showed Next's English 404 (now a translated 404 for every path, tested), the guest landing had two competing CTAs (one primary "Boshlash" now). verify + build + 39 e2e green.

## M12.5 — drafts and several tests on home (TZ 4.1) (2026-12-08)

Home now lists the other published tests (friends count), offers "continue your unfinished test" for a draft (`/create?resume=<id>` reopens it at the first unanswered question; e2e added), and keeps the tagline visible for guests (the flaky ru/en home test was a real race: the tagline only existed during session loading). verify + build + 40 e2e green twice in a row.

## M12.6 — separate desktop design (≥ 1024 px) (2026-12-08)

Owner feedback: on a PC the phone screen was just centred/stretched. Now ≥1024 px is its own layout: fixed left sidebar (brand, Home / Games / Messages / Profile, Create button, language switch; guests get Home / Games / Start), no bottom bar, wide content column, two-column home (my test ranking + side column with my places in friends' tests, season, resume draft, Telegram), 3-column games hub, left-aligned text. Phones (<1024) keep the bottom bar. e2e guards both layouts. verify + build + e2e green. Not done: desktop-specific designs for admin are separate (already sidebar); real art, tablet-specific tuning.

## M12.7 — card maker compact (2026-12-08)

Card maker: segmented switch (greeting / result) and a 2-column (3 on desktop) template grid with selected outline and locked hints, instead of a long stacked list. verify + build + 42 e2e green.

## M12.8 — tablet layout (768–1023 px) (2026-12-08)

Tablets now use the same shell as desktop in compact form: a 76 px icon rail (home, games, messages, profile, round create button), the language switch stays in the top bar, 3-column games grid, content column up to 640/900 px. Phones (<768) keep the bottom bar, desktop (≥1024) the full sidebar. verify + build + 42 e2e green.

## M13.1 — Mountain scene, language fix, funnier questions (TZ 4.1)

- New `MountainScene` (SVG + emoji art, temporary until real illustrations): every answer adds a landmark
  on the author's mountain; friends are climbers placed by score, the best at the summit. Used in the
  create flow, the friend flow, the result screen (replaces the step ladder) and the home "my test" card.
- Language mixing root cause: quiz questions followed the saved profile language while the page followed
  the URL locale, and shared links had no locale. Fixed: `POST /quizzes` accepts optional `lang` (page
  language wins), share links carry the locale prefix, a friend's page opens once in the quiz language,
  and the profile-language redirect is skipped on `/q/*`.
- 8 new light, funny habit questions per language (bank: 44 non-seasonal + seasonal).
- "Games do not play": production runs migrate + seed in the API pre-deploy command, so the question
  banks exist; BLITZ has only 10 questions per category/language (the minimum), so a round ends fast.
  Not reproduced locally; needs a real-device report and a bigger question pool (content, Q103).
- Still open: sound, per-answer micro-animations beyond the pop, own-mountain sharing card, retention
  loop (daily streak on the mountain), more landmark sets.

## M13.2 — Personalised questions, mountain banner, phone footer (TZ 4.1)

- Questions are now written as "{name} ...?" for all 44 bank entries in uz/ru/en; the API fills the
  placeholder with the author's name for the author and for friends (`personalize`, tested). Old
  first-person rows stay valid (no placeholder → unchanged).
- Mountain: the owner's name is a banner high over the peak ("G'ayratjonning tog'i").
- Phones no longer show the legal footer under every page; the three links live at the bottom of the
  profile tab (desktop/tablet keep the footer). `legal.spec` runs the footer check at desktop size.

## M13.3 — Return loop on the mountain card (TZ 2.3, 4.1)

- "N new friends climbed your mountain!" banner on the home card: new answers since the last visit
  (the last seen count is kept in localStorage per test; the first visit shows nothing).
- Streak chip (🔥 N days) with a nudge to play one game today when the streak is not yet counted.
- Empty-state hint now invites friends to climb the mountain. e2e covers the banner.
- Not yet: push/bot reminder when a friend climbs (needs the notification template, TZ 5.x), sound,
  shareable mountain picture.

## M13.4 — Mountain on the share card (TZ 2.2)

- The Story (1080×1920) and preview (1200×630) cards now show the mountain (SVG shapes; Satori has
  no emoji font, so the art is plain shapes). Not yet: friends' climbers on the card, sound.

## M13.5 — Cartoon mountains (owner's reference style)

- New `MountainArt`: flat cartoon vector (dark outline, lit/shaded rock faces, snow caps, clouds, grass,
  pines). Three palettes (alpine, dusk, green) picked per owner name, so each person's mountain looks
  different; the share cards use the alpine one. Still hand-drawn SVG: real illustrations from the owner
  (or generated art) can replace `mountain-art.tsx` without touching the scene logic.
- Banner is one line and no longer covers the peak.

## M13.6 — Mountain art, second pass

- Broader massif with notched ridges, gradient lit/shade faces, snow fingers, boulders, pines; the
  scene geometry (`TOP_Y`, `SLOPE`) was retuned so landmarks and climbers sit on the slopes.
- ElevenLabs image generation was tried for pro-quality art but the account has 0 credits left, so the
  art stays hand-written SVG. Open: replace `mountain-art.tsx` with real illustrations (Q104).

## M13.7 — Language pill

- The three always-visible language links are replaced by one compact pill ("🌐 UZ ▾") with a menu
  (phone/tablet top bar; desktop sidebar footer opens upward). Keyboard: Escape and outside click close it.
  Same behaviour as before: the pick is saved to the profile; shared tests (`/q/*`) keep their language.

## M13.8 — Friend result: verdict and "what they really picked" (TZ 4.1)

- Result card: a score-based verdict line ("You know them really well! 🔥").
- New `GET /quizzes/:id/my-recap` (auth, 403 until the viewer's single attempt is stored) and a recap
  list under the result: the author's real pick per question, ✓ "Nailed it!" or the friend's own miss.
  Reading of the TZ "no correct answers to the client" is recorded as Q105 for the owner to confirm.
- e2e covers the recap and verdict.

## M13.9 — Bigger question bank, mountain notifications

- BIZ bank: +24 third-person questions ({name}) across habits, character, food, friends, what-if and
  school/work (68 total with the seasonal ones), all in uz/ru/en. BLITZ still has 10 questions per
  category/language — content, not code (Q103).
- Author notification (already built: per-answer, 5/day cap, digest overflow, TZ 4.1) now reads
  "🏔 Dilnoza climbed your mountain: 6/10. Who is on top? 👀" in uz/ru/en; bot tests updated.
- Test hygiene: `analytics` partition test no longer collides with partitions left in a long-lived DB.

## M13.10 — Owner feedback pass (shell, bot language, layout)

- Bottom bar now shows on every screen (phone) except `/admin` and `/sponsor`; Mini App included. Legal footer stays hidden on phones.
- `ScrollToTop` on every route change; `.page` no longer forces a screen-tall minimum, so short pages do not scroll.
- Home: skeleton block reserves the main card's space (no "Yuklanmoqda…" jump); share button is icon-only.
- `/play` game tiles share one height/width.
- Season/template codes (e.g. `new_year_2027`) are shown through `pickName` localized names, never raw.
- Bot: language buttons tidied (short row on /start, one per row with ✅ on /lang).
- Tests: API 431 pass; e2e 49 pass (the 2 `zz-shots` screenshot-harness specs time out by design); new e2e for nav/tiles/scroll.
- Not done yet: "games do not play" not reproduced locally (needs Mini App context + owner detail); BLITZ pool expansion; entry-flow analysis (Instagram / bot / channels / groups).

## M13.11 — Content depth and entry flows

- BLITZ seed pool: ≥ 40 questions per category and language (was exactly 10, so every round repeated). Guard test `blitz-questions.test.ts`.
- Mini App `startapp` now routes duel and group challenge too (`lib/start-route.ts`, unit tests).
- Bot: prize deep link no longer loops back to the bot; tests for duel/group/prize and the fallback.
- `docs/entry-flows.md`: Instagram / bot / channel / group analysis with tested vs unverified parts.

## M13.12 — Design v2 "Night summit", content sync, daily fix

- New dark design system (`apps/web/src/app/[locale]/theme.css`): Unbounded + Manrope via `next/font/google`
  (no new package), aurora background, glass cards, per-game colour tones and Lucide icon tiles
  (`game-icon.tsx`, inline SVG flags instead of emoji/text flags), brand mark, floating bottom bar,
  desktop sidebar with user card, rank boards for regions/league, level ring + streak cards.
- Home: greeting, hero card, "Tezkor o'yinlar" strip, level/streak card; desktop two-column grid.
- No jitter: `<html data-session="loading">` shows a boot skeleton until the session is known;
  every loading text became a shimmer block. Telegram header/background colours match the app.
- Uzbek dates are spelled by hand (`lib/dates.ts`): browsers printed "2026 M12 13".
- Letters: no double hero; odd last choice tile spans the row; nav hidden during an active round.
- API: `ContentSyncService` seeds missing BIZ/BLITZ/SO'Z TOP/season/card content on boot in production
  (advisory lock, idempotent) — production had no BLITZ questions. Daily challenge re-deals a day
  stored empty before content existed. More Uzbek and Russian SO'Z TOP letter clusters.
- Tests: new `content-sync`, daily re-deal, word-top uz round, `dates` unit tests; e2e 43 pass.

## M13.13 — Smooth screens, letter day, play stage, real art

- No more pop-in: `lib/query.ts` (shared stale-while-revalidate cache in memory + localStorage per user)
  and `useScreenReady` render each screen in one frame; whole-screen `PageSkeleton` while loading.
  The optimistic session shows a returning person at once and API calls wait for the server's confirmation.
  Converted: home and its widgets, progress, regions, prizes, predictions, daily, letters.
- Play stage: a running round (BLITZ, SO'Z TOP, MEMORY, BIZ answer/create, letters) fills the screen;
  route art, bars, footer and ads hide; no page scroll; an exit button. Telegram haptics and swipe-down lock.
- Letters: the app sets the letter day (setting `letters.open_every_weeks`, Q107); countdown hero,
  sealed preview with one word a day, "who may write" switches that save instantly.
- REAKSIYA removed from web, API and settings (Q108).
- Generated 3D art (`public/art/*.webp`) for every game tile, route hero, home hero and result trophy.
- Prizes as tickets with a code stub; predictions as poll bars; daily parts as game rows; profile header
  with Telegram status and a settings list.
- Research: `docs/design-research.md`.

## Prize recommendations (Q109, 2026-12-08)

- Admin section "Sovringa tavsiya": daily and weekly lists (VIP / Premium / Starter), current-period standings with the rule that holds each person back, "given" list, settings (slots, rules, prize per level).
- Backend: `recommendations` module, migration `20261208240000_recommendations` (frozen snapshots, one win per person enforced by a partial unique index), settings `rec.*`, permissions `recommendations.read` / `recommendations.award` (Prize Manager role; re-run the admin seed to add them to existing roles).
- Tests: `test/recommendations.test.ts` (ranking, rule filters, period isolation, no backfill, one win, left-channel refusal, group award, 2FA and permissions), `rec-periods.test.ts`.
- Audit of admin clarity and Sellzen integration plan: `docs/audit-admin-sellzen.md`.

## Sellzen connector, Davra side (Q110, 2026-12-08)

- Prize fields `connector*`, table `connector_batches`, migration `20261208250000_sellzen_connector`; `SellzenConnectorService` (configure, replenish, autoReplenish), admin endpoints `admin/prizes/:id/sellzen[/replenish]`, worker top-up in the `prize-lifecycle` job.
- Admin UI: "Sellzen bilan ulanish" block on the prize page (uz/ru/en).
- Tests: `test/sellzen-connector.test.ts` (order, import, retry without double import, wrong duration, signed webhook, auto top-up and cooldown).
- Env: `SELLZEN_API_URL`, `SELLZEN_PARTNER_KEY`, `API_PUBLIC_URL` (see `.env.example`).

## Admin P0: plain language, attention block, system health (2026-12-08)

- Dashboard: "Diqqat talab qiladi" block (held letters, reports, low prize stock, overdue invoices, failed Sellzen orders, failed jobs) with a link to the right section; period and language filters; one-sentence hints under the activity numbers. API: `GET admin/attention`, `GET admin/system-health` (`AdminOpsController`).
- New section "Tizim salomatligi": database, queues, Sellzen connection in plain words.
- Jargon removed in uz/ru/en: DAU/WAU/MAU, North Star, K-factor, funnel object/event codes (translated, unknown codes shown raw), prize limit formula and webhook text.
- Tests: `test/admin-ops.test.ts`.
- Still open from P0: winner confirmation queue (Q71), explicit revoke/"used" buttons are in the voucher list already; P1 reports, Excel export, role editing.

## Admin P1: reports with charts and Excel (2026-12-08)

- New section "Hisobotlar": Prizes (stock, given, used, expired, used share, per-day chart), Advertising (shown, clicked, click share per campaign, per-day chart), Finance (invoiced, paid, debt, overdue per sponsor, per-day money chart). Period 7/30/90 days.
- Download as Excel (`exceljs`, approved by the owner) or CSV, headers in the staff member's language. Each report needs the permission of its section (`prizes.read`, `analytics.read`, `finance.read`). Aggregates only, no personal data.
- API: `GET admin/reports/:kind`, `.../export.xlsx`, `.../export.csv` (`modules/reports`). Tests: `test/reports.test.ts`.
- Still open from P1: pagination of long tables, role editing UI, alerts centre, other reports (moderation, question quality, growth impact, level/region).

## Admin P1: staff and role editing, paging (2026-12-08)

- Staff page: add a staff member (temporary password, roles), change a person's roles, create a role, edit or delete a role's permissions. Permissions are shown as plain sentences grouped by area (uz/ru/en); Super Admin stays locked; sponsor cabinet roles are hidden from the staff picker. All changes need the 2FA code and are audited (API existed already).
- Paging (20 per page) added to the staff, roles, prizes, vouchers, moderation queue and word list, broadcasts, debtors and invoices tables. Question list is capped server-side at 25 (no paging yet).
- Test: `permission-labels.test.ts` fails if a new permission has no label in any language.

## Admin: alerts centre, winner review, more reports, Sellzen reconcile (2026-12-08)

- Alerts centre: one live alert per key (partial unique index), acknowledge hides it, a worse count re-opens it, one-off alerts auto-resolve after 3 days. Covers held letters, reports, low stock, overdue invoices, failed or mismatched Sellzen orders, pending reviews, failed jobs, gate abandonment. Section "Ogohlantirishlar" with a badge in the nav; optional `ALERTS_WEBHOOK_URL`. Tests `test/alerts.test.ts`.
- Winner review queue (Q71): see `docs/open-questions.md`. Tests `test/prize-review.test.ts`.
- Reports added: moderation, question quality, levels, regions, growth sources (new players by source and next-day return). Ad-network impact on groups is NOT measurable: group behaviour is not stored (Q13), so growth shows acquisition and return rate only.
- Question list: server paging (25 per page).
- Sellzen reconcile: Sellzen `GET /api/partner/davra/reconcile` (issued, used, paid afterwards per batch). The `prize-lifecycle` job compares with Davra vouchers, fills `connector_batches.reconcile_*`, a difference raises the `sellzenMismatch` alert. The prize page shows sync state, used at Sellzen and paid afterwards.
- Owner decision needed (not built): PDF invoices and VAT/refunds (Q62, accountant), Sentry/PostHog (libraries and network), k6 load tests, creative file upload (Q61), Instagram offer, ad-network impact measurement (Q13).
- Owner to-do: set `DAVRA_PARTNER_KEY` (Sellzen) and `SELLZEN_API_URL`, `SELLZEN_PARTNER_KEY`, `API_PUBLIC_URL` (Davra); create and connect the Starter/Premium/VIP prizes; re-run the admin seed; set `prizes.new_account_tg_id_above`; fix GitHub billing so CI runs.

## Production pass (2026-12-08, after the owner approved the remaining libraries)

- Sentry for API, worker and web (`common/monitoring.ts`, `instrumentation*.ts`), scrubbed of personal data, off without a DSN. PostHog forwarding was already built; tests added (`posthog-forward.test.ts`, `monitoring.test.ts`).
- k6: `smoke.k6.js` added; the existing scripts had never run (bad deviceId, a game that does not exist, shared cookie jar) and are fixed. `LOAD_TEST_TOKEN` lets a single load generator skip the per-IP limits on staging. The first real run found a connection-pool deadlock on game completion (7 % of completions failed after 5 s); fixed by reading settings before the transaction and `DATABASE_POOL_MAX`.
- Uploads (Q61): table `uploads`, `UploadsModule`, creative image upload in the sponsor order form, PDF contract upload and download for staff. Tests `uploads.test.ts`.
- New staff section "Homiylar va reklama": sponsor applications (approve, reject, suspend), campaign review (approve, return, reject, pause), contracts, price list. The API existed, the panel did not.
- Question editor: create in three languages, change status, CSV import with a dry run, export.
- Instagram offer (Q94): a running sponsor campaign can carry its own Instagram page.
- Q13: the test group is stored per new player; report "Reklama tarmog‘i ta’siri".
- CSP: `script-src 'self'` plus Telegram; an e2e test fails on any violation on the main pages.
- Not built on purpose: PDF invoices (owner said not needed now), refunds and VAT (Q62, accountant), S3 storage (volume is enough for now).

## M13.15 — Screens appear once: no white boxes, no old versions, language in one tap

- White flash found by a filmstrip crawl of every user page (slow 4G): the old light-theme rule
  `[aria-busy='true']` painted whole-page skeletons near-white on daily, games, letters, predictions, prizes,
  regions and recap. Now dark; the crawl shows no white frames on any user page.
- Old versions first: HTML documents are sent `no-store` from `src/proxy.ts` (pages stay prerendered on the
  server); the local data cache (`lib/query.ts`) is scoped to the build and shows stored data only when it
  is under 30 minutes old, so a deploy never shows removed parts first.
- Pictures: `/art/*` is cached for a week (was `max-age=0`, so every view re-asked the US server and images
  appeared after the page). Card maker waits for all thumbnails and keeps both tabs' templates in the cache.
- Language: switching worked only on the second try — the remounted page saw the old profile language and
  sent the person back. The pick is now kept in a cookie, the session and the stored profile
  (`lib/lang-pref.ts`), and the server opens a returning person's language directly (`src/proxy.ts`).

## M13.14 — No white flash, back works, mountains, premium cards

- First paint is dark: inline `html,body` background, `color-scheme: dark` and `theme-color` in `<head>`;
  the Telegram SDK is injected early from an inline script only inside the Mini App; home hero and tile art
  are preloaded; fonts use `display: block`. Filmstrip on slow 4G: dark skeleton → full page at once.
- Leaving a round: the play-stage exit always goes to `/play` (word-top and memory exits used to point at
  their own page and did nothing); the Telegram BackButton is shown on inner screens and presses the exit.
- BIZ create/answer: compact options and mountain on short screens; the Mini App uses
  `--tg-viewport-stable-height`.
- "My mountain": 4 generated scenes (picked by the owner's name), 12 generated landmark props instead of
  emoji, friends shown as names only, placed by rank with a no-overlap layout (`lib/mountain-layout.ts`).
- Game tiles: art and name only.
- Language pill moved into the home header (logo · language · avatar); home has no empty top row.
- Card maker: every template is a framed art thumbnail (`public/art/cards`), locked ones dimmed with a lock.
- Share cards (quiz, greeting/result/recap, milestone): drawn over generated art (`assets/cards`) with a
  "link here" zone; rendered PNGs are kept in a 64 MB in-memory LRU (Q111).
- Fixes: 10 tier dots no longer widen the page on a 360 px phone; bottom-nav labels stay on one line.

## M13.16 — Amsterdam region and load for millions (TZ 7.3, 9.5)

- Production moved from Railway US-East to Europe-West (Amsterdam): Postgres and Redis volumes migrated,
  then api, worker and web. Data kept (content sync found the existing rows), Telegram webhook re-registered.
  No manual backup was possible first: volume backups need Railway Pro (Q112).
- Load test on 2 M users, 6 M games, 6 M XP rows, 1.2 M quiz answers, 300 k daily players and 500 k league
  members (`infra/load/flows.mjs`, plain Node). Freezes found and fixed:
  - **Weekly league join** counted every member of the tier under one lock on each player's first game of the
    week (109 ms with 500 k members → about 9 joins/s for the whole platform; game completions timed out
    at 5 s). Now a Redis seat counter (seat n → group ⌈n/30⌉), no lock, no scan; database path kept as the
    fallback when Redis is down.
  - **Daily challenge** read and sorted all of the day's players on every `GET /daily` (1.5 s at 300 k). Now
    a Redis sorted set per challenge (total and earliest finish packed in the score), kept current as parts
    finish, rebuilt once if lost; the viewer's own entry is rewritten on each view.
  - **BIZ answers**: every answer locked the quiz row for the whole transaction and updated the shared
    question statistics inside it, so answers to a viral quiz (and, through the shared question rows, all
    answers) queued. Now `FOR KEY SHARE` + counter update last; statistics and rank after commit.
  - **Home social proof** counted 2 M users on the request path whenever the cache expired, several
    requests at once. Now one refresh at a time, stale value served meanwhile.
  - **TAXMIN** counted all picks on every view; counts are shown only after picks close, so only closed
    events are counted, cached for 10 minutes.
  - **Indexes** for every per-user lookup and profile merge that scanned a table (`quiz_answers.user_id`,
    `league_members.user_id`, …) and for the social-proof queries (migration `20261209000000_scale_indexes`).
- CGNAT (Q35): sign-in limits per IP raised (guest 3000/h, Telegram 1200/10 min, refresh 2400/10 min) with a
  tight per-device guest limit (60/h).
- Live rooms never got their real-time feed in production: Socket.IO asked for `/api/socket.io/`, Next.js
  redirected away the trailing slash and the API answered 404. Both sides now use the path without the slash;
  the client is WebSocket-only so API replicas need no sticky sessions. The room e2e now checks the socket.
- `DB_POOL_MAX` sets Postgres connections per process (default 20 since the admin branch merge, see M13.17);
  `docs/ops.md` → "Scaling" has the numbers for adding replicas.
- Result (one local API process on a shared 4-core box, 50 virtual users walking all flows): about 430 req/s,
  0 errors, no lock waits in the database log. Gates: `pnpm verify` (442 API tests + web tests), 42 e2e (the room test now checks the live socket).

## Merge of origin/main and launch review (2026-12-09)

- Merged `origin/main` (scale work: indexes, Redis daily boards, share-card art, REAKSIYA removal, region move) into the audit branch. Conflicts resolved keeping both sides: one pool setting `DB_POOL_MAX` (default now 20; main had 10), k6 scripts keep the UUID/CookieJar/MEMORY fixes, open questions renumbered (main's share-card and region notes are Q111/Q112; Q35 takes main's newer per-device wording).
- `pnpm verify` green after the merge (498 API tests).
- Status audit refreshed. Honest remaining list is in `docs/launch-checklist.md` (owner items) and `docs/status-audit.md` (build items).

## M13.17 — Admin work merged; every admin control reaches the user side (TZ 8.2, 10.1)

- The admin branch (sponsors and ads, prize recommendations, Sellzen connector, reports, alerts, uploads,
  question editor, Sentry, CSP) is merged with the user-side branch. One pool setting remains,
  `DB_POOL_MAX` (default 20, the k6 finding); the load-test token now skips per-IP and per-device limits.
- Audit of admin → user wiring. Already connected: game on/off, attempt limit and round length; question
  bank status; moderation (hidden quizzes and letters); prizes and Sellzen activation links in "Sovrinlarim";
  `prize_won` bot message; letter day; translation overrides; seasons; ad network; channel gate.
- Fixed:
  - **Content sync undid admin edits**: on every deploy the production content sync rewrote the text of
    BIZ questions, BLITZ answers and season dates that staff had changed. It now only adds missing rows
    (`seedBiz/seedBlitz(…, false)`). The pre-deploy `prisma db seed` did the same and now also only adds
    rows when `NODE_ENV=production`; a local seed still corrects. Test in `content-sync.test.ts`.
  - **Switched-off games stayed in the menus** (tap → "o‘chirilgan"). New public `GET /api/v1/games/status`
    (`{ disabled: [...] }`, 30 s cache); home and the games hub hide those tiles.
  - **Data export / deletion**: the privacy policy promises it and staff see requests in Users, but the app
    had no way to ask. Profile → "Ma’lumotlarim": ask for a copy, or for deletion (with a confirmation);
    an open request shows its date.
  - **Blocked accounts** silently became a fresh guest. The app now shows one "Hisob bloklangan" screen
    (on start-up and as soon as any request answers `USER_BLOCKED`).
  - Error texts in uz/ru/en for codes users can meet: `USER_BLOCKED`, `SESSION_EXPIRED`,
    `DAILY_NOT_AVAILABLE`, `CARD_LOCKED`, `CARD_REJECTED`, `AGE_GROUP_REQUIRED`, `CONSENT_REQUIRED`,
    `TERMS_REQUIRED`, `GAME_NOT_AVAILABLE`.
- Not wired, owner to decide: `platform.name` and `platform.logo_url` can be edited but the app shows the
  built-in name and logo (Q113).
- e2e: `admin-wiring.spec.ts` (hidden tile, data requests, blocked screen).

## M13.18 — Viral loops: bot links, groups, channels, stories, short domain (TZ 2.1, 2.2, 3.2, 3.3, 4.5)

- **Every Telegram share goes out on the bot address.** The API reads `getMe.has_main_web_app` at start-up
  (and every 10 min). With the Main Mini App switched on in BotFather, links are
  `t.me/<bot>?startapp=<payload>` (one tap into the shared object); without it, `?start=<payload>` (bot chat
  with an "open" button). The web learns the form from `GET /api/v1/share/config` (`{ bot, mainApp }`).
  Test, duel, card and letter-box shares, the "share elsewhere" button and "my test" all use it, with an
  invitation text in Telegram's share screen. A new share kind `c` (card) is routed by the bot and the Mini App.
- **Instagram Story** keeps a web link, like Archa does, but short: `<site>/s/<payload>` redirects to the
  object with `ref` and `src=instagram`, so a friend without Telegram plays in the browser (guest-first).
- **Story card** (quiz): a hook line under the title ("Tog‘imda sening joying qayerda?"), "be the first" on an
  empty test / "N friends already climbed" after, and the site address under the link frame.
- **Groups.** Play hub and the group challenge page have "Guruhda o‘ynash → Guruhga qo‘shish"
  (`t.me/<bot>?startgroup=challenge`). Telegram then sends `/start challenge` in the group and the bot posts a
  challenge card at once. When the bot joins any group it greets with a "🏁 Chellenjni boshlash" button
  (works for whoever presses it) and an "open" button; `/challenge` still works.
- **Channels.** "Kanalimga joylash" now starts with "1. Botni kanalga admin qilish"
  (`?startchannel&admin=post_messages+edit_messages`). When the bot becomes a channel admin it writes to the
  person who added it what to do next.
- **Menu button** is set at start-up to the current web address, so a domain change needs no BotFather step for it.
- **Domain**: the web moved from the generated Railway name to `https://davra.up.railway.app`
  (`WEB_BASE_URL` on web/api/worker, `WEB_ORIGINS` on api/worker). Webhook and all bot buttons follow it.
- Tests: `bot-links.test.ts`, bot integration (group greeting, `/start challenge`, channel admin, card
  payload), `share/config`, start-route; e2e: share link is a bot link, `/s/` redirect, add-to-group card.

## Bot look (2026-12-09)

- Welcome message now arrives with a picture, a friendlier text and the language buttons; falls back to text if the picture cannot be fetched.
- Bot profile set automatically: descriptions and menu button in uz/ru/en; optional one-off profile picture upload (`BOT_PROFILE_PHOTO_SYNC`). Notifications for prizes, milestones, streak rewards and league promotions carry a banner. Tests: `bot-setup.service.test.ts`, `bot.messages.test.ts`, `notification-render.test.ts`.

### M13.18 follow-ups (owner feedback, same day)

- **Cards wrote outside the frame**: the app showed the landscape link preview (art left, text on the plain
  right side). New `/card/card/<id>/frame` (900×1350, text inside the template frame) is what the app shows;
  the link preview also draws the text inside the art. Greetings sit in the middle of the frame, results above
  the trophy.
- **Game tiles**: an older `.game-grid .game-card` rule out-weighed the centred layout, so icon and name stuck
  in the top-left corner. Now centred, larger icons; the single wide tile lays out icon + name in one row.
- **Every share card** (quiz, card, milestone; story, preview, frame) shows the bot address
  (`t.me/<bot>` with the Telegram mark) and, in small letters at the very bottom, "Homiy: <CARD_SPONSOR>".
  Production: `CARD_SPONSOR=Sellzen.uz` on the web service; empty = no line, any sponsor can take it.

## Viral core: "who knows me" + secret letters (2026-12-09)

Archa went viral on "how well do you know me" and anonymous letters that open later, not on games. Both already existed but were separate; now they are one loop:

- A friend's result screen offers "write a secret letter to {author}" (anonymous allowed) before "create yours". `GET /quizzes/:id` returns `authorLetterBoxId`.
- When a letter arrives the owner gets a bot message ("a new secret letter, who wrote it? one word opens every day") with the banner picture, max 3 a day; held letters are not announced; the text and author are never in the message.
- The author's own test page shows how many letters are waiting and links to the inbox.
- Home hero text now says the whole loop in one sentence (make a test, put the link in Story, friends answer and write you a letter).
- Tests: biz (box id), letters (notification), notification-render, e2e (write-letter on the result).
- Measure next: letter_sent from `src=quiz_result` per answered quiz (share events) and the share of friends who write a letter.

## Welcome picture with text (2026-12-09)

- The welcome message picture now has the headline and the three steps written on it, one image per language (`apps/web/public/bot/welcome_{uz,ru,en}.jpg`), chosen by the user's language.

## Viral loop report (2026-12-09)

- Admin > Hisobotlar > "Viral halqa" (also Excel/CSV): published tests, people who answered, share who then wrote the author a letter, share who then made their own test, and the north star (authors with 3+ friends in 7 days), plus a daily chart of answers, letters and new tests. Aggregates only. Test: `reports.test.ts`.
- Read it after launch: if "answered -> letter" is low, make the letter card on the result screen louder; if "answered -> own test" is low, shorten the create flow.

## Letter link beside the test link (2026-12-09)

- The author's share screen has a second button, "Menga sirli maktub yozdirish": it shares the author's letter box link (`/l/{box}`, or the bot `letter_box` deep link inside the Mini App) so friends can write secret letters without taking the test. Tracked as a `share` event on the letter box. E2E: `biz.spec.ts` (`share-letters`).

## Production audit (2026-12-09)

- Checked: `pnpm verify`, build, full e2e (48/48, mobile + desktop), Prisma migrations (40, schema up to date), uz/ru/en dictionaries (same keys, none empty), internal routes and the `/s/` short link (handled in `proxy.ts`), share payloads (`letter_box`), Railway production (api, worker, web healthy; webhook registered; Mini App on; content synced).
- Fixed: 5 dependency advisories in production packages (`ws`, `unzipper`, `uuid`, `glob`, `effect`) with `pnpm.overrides`; `pnpm audit --prod` is clean.
- Left for the owner (not code): the lawyer's retention rules for erasure (Q43, staff run erasure by hand), BotFather `/setdescriptionpic`, Sentry DSNs, backups/PITR and a restore drill, domain, GitHub billing (CI cannot start), a real-Telegram manual pass.

## Friend wording and letter reveal (2026-12-09)

- The friend's start screen, the bot invite and the channel post now speak to the friend: "Sen {name}ni qanchalik yaxshi bilasan?" (ru/en too). Before, the friend read "{name} seni qanchalik yaxshi biladi?", which is the author's line. The author's home tagline stays as it was.
- Letter reveal: a word that opened since the owner's last visit pops in with a glow and "A new word opened"; a letter that just opened completely turns open with a glow and "The letter is open!". Remembered per device in `localStorage` (`davra.letters.seen`); the first visit celebrates nothing; reduced-motion users get no animation. E2E: `letter-reveal.spec.ts`.

## Admin account on start-up (2026-12-09)

- The first Super Admin is now created by the API itself at start-up (idempotent, only when no admin exists and the bootstrap env is set), because the manual `db:seed` step could not be relied on in production. Built-in roles and permissions are refreshed at the same time. Test: `content-sync.test.ts`. Sign-in steps: `docs/ops.md`.

## Compact profile on phones (2026-12-09)

- The profile screen (Mini App and phones) was too tall and the first screen was a banner plus a big level ring. On screens under 1024 px the banner is hidden on the profile, the name is aligned next to the avatar, and the level and streak cards are compact (page about 15% shorter, no horizontal overflow at 360 px, also with 130% text size). The banner glow no longer reaches past the screen edge.

## Long names no longer widen the page (2026-12-09)

- A long Telegram name ("Sellzen AI | Tillar va …") widened the profile, so the cards were cut off at the right edge in the Mini App. `.stack` is now one shrinkable column (`minmax(0, 1fr)`), which protects every screen from a long unbreakable name or word. Reproduced at 360 px (page 425 px wide) and covered by `profile-longname.spec.ts`.

## Group challenge replay (2026-12-09)

- A group challenge was one play per person. Now a member can play up to 3 times (`MAX_ATTEMPTS`), one attempt at a time, on the same pinned questions; the best completed, non-suspicious score is what the top 10 shows. New table `group_challenge_attempts` (migration `20261209100000_group_challenge_attempts`, existing plays backfilled as attempt 1). API: `me.attemptsLeft`, `canPlay` true again after a finished attempt; 409 `ALREADY_PLAYED` while one is running, 409 `NO_ATTEMPTS_LEFT` when used up. The page shows "Play again" and attempts left (uz/ru/en). Test: `group-challenges.test.ts`.

## Admin 2FA switch (2026-12-09)

- Owner asked to drop the admin two-step sign-in for now. It is a switch, not a removal: `ADMIN_REQUIRE_2FA=false` (default true) makes the password alone sign in (`step: 'session'`) and skips the code on critical actions. Test: `admin.test.ts`.

## Admin insights: live, growth, promo codes (2026-12-09)

- **Jonli (Live)**: how many people are in the app now (heartbeat in the last 90 s), where they are (page or game), web vs Mini App, how long the current visit lasts, last-24 h active/new/link opens. Names list only for staff with `users.read`. Refreshes every 15 s. The app sends `POST /presence` every 30 s while the tab is visible (signed-in people only; nothing for admin/sponsor pages). Kept only in Redis for a few minutes.
- **O‘sish va manbalar (Growth)**: new users by day (new, via friend, active), signup sources with quality (verified, returned next day, active 7 d), platforms, the friend-link funnel (share → open → answer → signup → returned → created own) with step rates, by object type and by link `src`, and the top 50 inviters (brought, returned, verified, shares, opens, conversion).
- **Promo-kodlar (Promo)**: how the Sellzen code flow works (6 steps), connection state, stock/given/redeemed/expired per prize with redeem rate and low-stock flag, given vs redeemed by day, last 15 Sellzen orders with errors and reconcile state, last 25 status changes. Codes are never shown.
- API: `apps/api/src/modules/insights` (`/admin/insights/{live,referrers,funnel,sources,vouchers}`, permissions dashboard/users/analytics/prizes.read). Tests: `test/insights.test.ts`, `e2e/admin-insights.spec.ts`. Design: `views/insights.css`, SVG charts without a chart library.

## Admin audit: every section (2026-12-09)

- Walked all 20 admin sections in a browser (also at 6× CPU slowdown): every section opens in 0.3–0.6 s, API calls take 10–60 ms, no errors. The "stuck" feeling came from the screens, not from speed.
- **Bug fixed**: Sozlamalar sent number settings as text, so every number save failed with `SETTING_INVALID`. Now it sends numbers. Covered in `e2e/admin.spec.ts`.
- Every save now shows a "Saqlandi ✓" or "Saqlanmadi" toast. A thin bar at the top shows while a request runs, and buttons are disabled while busy.
- Nav is split into 6 groups (overview, growth, people, content, prizes and sponsors, system).
- Long sections are split into tabs that render only the open tab: Kontent (games, questions, TAXMIN, partner games), Xodimlar (staff, roles), Sozlamalar (9 groups plus translations). Create and import forms stay folded until opened.
- Settings show plain-language names in uz/ru/en with the key in small text, mark changed values with their default, and save on Enter.
- Games show names instead of codes, with an on/off chip.
- With `ADMIN_REQUIRE_2FA=false` the 2FA code box and "enter the code above" hints are hidden (`/admin/auth/me` returns `twoFactor`).

## Admin design pass: every page (2026-12-09)

- Filled a separate local database with realistic data (400 people, sponsors, prizes, codes, reports, invoices, broadcasts). Took screenshots of every admin section and every inner tab at 1440 px and 390 px, then fixed what they showed.
- **Tables**
  - Short values and amounts no longer break over two lines. Action buttons stay on one line. All-number columns align right.
  - Empty tables say "Hozircha hech narsa yo‘q".
  - A table that is too wide scrolls inside its own box. The page never scrolls sideways.
- **Controls**
  - Buttons and inputs are compact (the app's 52 px touch size made every table row twice as tall).
  - Check boxes no longer stretch across the row.
  - Filters sit in one row.
- **Forms**
  - Labels sit above their fields. Fields form a grid on wide screens.
  - Create forms in Sovrinlar, Xabarlar and Moliya fold until opened. Sovrinlar, Xabarlar and Moliya now have a page title.
- **Tabs and pages**
  - The same tab bar is used in Hisobotlar, Homiylar, Audit, G‘oliblar and Tavsiya. In Tavsiya the tabs were stacked; in Hisobotlar they wrapped.
  - The moderation queue is a grid of cards. Before, its buttons were spread across the whole width.
- **Text and values**
  - One date format everywhere: 10.12.2026 09:32.
  - User statuses and TAXMIN phases show as coloured chips with uz/ru/en names.
  - A missing translation for the activation link label is fixed.
  - Word values in stat tiles ("Ulanmagan") are no longer cut.
  - Daily bar charts with only a few days no longer turn into giant blocks.

## Result screen: "test your friends" call to action (TZ 2.2, 4.1)

- On a friend's result screen the "create your own test" button used to sit low on the page, below the letter card, as a plain button. It is now a bright card right under the score: "Test your friends: how well do they know you?" with one white button.
- The same sentence is on the share screen and, shortened, in the home hero text (uz, ru, en). The quiz intro and "letter sent" screens stay unchanged to keep screens short.
- The secret-letter button became secondary so the create button is the single main action.

- The author's share screen also shows "Test your friends: how well do they know you? Send them the link." (uz, ru, en).

## Sharing: bot for web friends, picture + link, stories (2026-12-09)

- A friend who plays in the browser had no way back: the result page now has "Open the Telegram bot" (`?start=` with the quiz payload; its Start button follows). In the Mini App the person is asked once to let the bot write to them (`requestWriteAccess`).
- Mini App "send to Telegram" now sends the card picture with the invitation and the link under it: `POST /share/prepared` calls `savePreparedInlineMessage` (Bot API 8.0) and the client opens `shareMessage`. Old clients fall back to the text share. Browsers use the Web Share API with the picture file plus text and link.
- Telegram Story: a link in a story caption is not tappable (only Premium widget links are), so the caption now carries the bot's `@mention`, which is always tappable; Premium still gets the widget link.
- Instagram Story: the share sheet was opened after a 3 s wait, so browsers had dropped the tap permission. The picture is now loaded ahead and the share sheet opens inside the tap. In the Mini App the picture is saved, then Instagram's Story camera (`instagram://story-camera`) is opened. Needs a real-phone check: Instagram has no web way to open Story with a picture.
- Tests: `share-prepared.test.ts`, `biz.spec.ts` (open-bot link).

## Picture share: failure is now visible (2026-12-09)

- Production logs show `POST /share/prepared` answered 200 on real phones, so the failure happens when Telegram sends the prepared message. Likely cause: Telegram accepts only JPEG for an inline photo and the card is PNG (open: adding `sharp` as an explicit dependency would allow a JPEG card; owner to approve). The Mini App now listens for `shareMessageFailed`, tells the person, shows Telegram's error code and falls back to the text + link share.
- JPEG card added (owner approved `sharp`): `/card/quiz/<id>/jpg` is the 1200x630 preview as JPEG; `POST /share/prepared` now sends that URL. E2E checks the JPEG.

## Games: richer questions, readable rounds, sound (2026-12-09)

- Blitz pool is 3–4x bigger (seed generators + facts in uz/ru/en): general ~130, english ~130 (+ ~290 uz/ru word items), logic ~110, and new categories math (~330), science (~47), uzbekistan (~45). Existing databases pick them up through the content sync (upsert by lang+category+text).
- Round screen: the question sits in its own large card; options are neutral cards with an A/B/C/D badge instead of four huge saturated blocks (people were tapping by colour). The tapped option flashes ~170 ms, a new question fades in; correctness is never shown.
- Sound (`lib/sound.ts`): WebAudio tap/next/tick (last 5 s)/finish effects, a mute toggle, and in English rounds a "Listen" button plus "Auto-read" that reads the English word or sentence with the browser voice (`speechSynthesis`). Needs a real-phone check (voice availability in Telegram WebView).
- New picker cards: Math, Science & nature, Uzbekistan (`BLITZ_CATEGORIES` extended).
- Proposals for the owner: `docs/game-ideas.md`; Q117 in open-questions.

## Sponsor and Davra channel tasks for XP (2026-12-09)

Owner decision: the only mandatory gate is Davra's own Telegram channel, and only if the admin sets one. Sponsor channels (Sellzen and others) and Instagram are optional tasks that give XP.

- **Admin → "Vazifalar va kanallar"** (`campaigns.read` / `campaigns.write`):
  - Add, edit, turn off or delete tasks (delete only while nobody has done the task). Each task has: Telegram channel or Instagram link, uz/ru/en titles, XP (0–1000, set by the admin), owner (Davra or a sponsor, optional paid campaign), dates and a completion limit.
  - "Majburiy" can be ticked only for a Davra Telegram channel (at most 2). With no mandatory channel there is no gate at all.
  - "Botni tekshirish" checks that the bot is an admin in the channel.
  - The table shows passed/limit, still in after 24 h and 7 d, and XP given.
- **Users**: the profile has a "Vazifalar" card (Join + Check for Telegram, Open + Done for Instagram). Home and Prizes show a short teaser with the XP left. Only Telegram-verified users get task XP; guests see a hint.
- **Rules**
  - Task XP goes to the XP journal (`source_type 'sponsor_task'`). It raises the level but does not count for the weekly league or prize ranking.
  - Telegram membership is checked by the bot. Leaving within 7 days takes the XP back (a minus journal row), and coming back later gives no XP again.
  - If the check fails for technical reasons, the gate lets the user through with no XP. The 24 h and 7 d recheck grants the XP once the user is really in.
  - Instagram cannot be checked, so "Done" counts only 5 s after "Open". It gives a small XP and no money.
  - When a task reaches its limit it turns off, and its campaign finishes.
- The old "follow on Instagram" step in the create flow and the `instagram.follow_url` setting are replaced by an Instagram task (migrated automatically).
- API: `apps/api/src/modules/tasks` (`/sponsor-tasks`, `/admin/tasks`), migration `20261209200000_sponsor_tasks`. Tests: `test/tasks.test.ts`.

## IQ test (2026-12-09)

- New game `iq` (`/iq`, duel-capable, result card): 30 original items (matrix, odd-one-out, figural analogy, number series, letter series, mental rotation), generated from a seed, drawn as SVG, scored on the server with an item-response model into a deviation IQ (mean 100, SD 15) with a 95% range, percentile and skill split. Method, limits and next steps: `docs/iq-test.md`, Q118.
- Share: "IQ: N. Can you beat me?" card and a duel on the same test (`/d/<id>`).
- Tests: generator uniqueness/determinism/no fixed answer position, scoring monotonic and sane, e2e `iq.spec.ts`.

- IQ test v2 (TZ 4.x): 25 varied tasks, level breaks, rushed detection, certificate result, rating endpoint and list. Tests, e2e and build pass.

- Growth (TZ 2.1): IQ duel is made from the finished test (`POST /duels/from-session`, no second sitting), one tap opens the share sheet with the score in the text (invitation first, link below), the friend sees the score to beat, IQ result card is a certificate. See docs/growth-and-costs.md.

- Growth (TZ 2.1): a duel can be made from a finished IQ, BLITZ or SO'Z TOP round (`POST /duels/from-session`, optional `params`), so nobody plays twice; counted rounds only (flagged rounds keep the old "play first" duel). IQ rating has a Friends/Everyone tab; after an IQ duel the player can chain the next friend. Region points already come from XP of every game, so IQ and BLITZ feed the regions contest.

## Profile hub (2026-12-10, TZ 2.3)

- XP is the single main number. Named ranks by XP (Bronze, Silver, Gold, Diamond, Boss, Emperor) replace "level N" in the UI; `GET /progress` adds `xp.rank`, `invited`, `heroGender`, `regionCode`.
- One ranking in the profile (`GET /progress/ranking?scope=all|region|friends`) replaces the scattered boards; the regions contest stays one tap away. Weekly league and streak shrank to compact lines; invited-friends count is a visible chip.
- Hero: one character per XP rank (kid explorer ... emperor), no gender choice (migration `20261210120000_drop_hero_gender`). Art is `apps/web/public/heroes/<rank>.svg`, interim until the Figma AI redraw (credits reset 2026-12-10 00:00 UTC).
- Tasks card shows what finishing all tasks does to the next rank.
- Profile simplified (2026-12-10): weekly league card and the region tab removed from the profile and the home card (the rank is the only ladder); ranking has two tabs (all / friends). `/regions` page stays reachable from the play hub; the league API is unchanged. Owner to decide whether the regions contest and leagues are kept at all.
- Tests: `ranks.test.ts`, `progress.test.ts` (rank, invited, three ranking scopes, hero gender), e2e `progress.spec.ts` (hub).

## Profile redesign (2026-12-09, TZ 2.3)

- Profile is now one short screen: hero + rank + XP + "XP to next rank" bar (the six-rank ladder is gone), two chips (streak days, friends), ranking top 3 + my own place (never the full list), tasks, shortcuts (letters, prizes, cards).
- Removed from the profile: streak explanation text, "my data" box (copy / delete requests), legal links (the global footer is hidden on the profile; legal pages stay reachable from every other screen).
- Friends count (`GET /progress` → `invited`) now means everybody tied to me: signup referrals, people who solved my BIZ tests (and authors of tests I solved), duel opponents. Before, it counted only referral signups, so it showed 0 for guests who solved a test. The "friends" ranking tab uses the same set.
- Test: `apps/api/test/progress.test.ts` (quiz answerers count as friends).
- Figma: MCP connected (file "Davra — Profile heroes"), but Figma AI credits are exhausted until 2026-12-10 00:00 UTC, so the hero redraw is NOT done; `apps/web/public/heroes/*.svg` stay interim.

## Home screen shortened (2026-12-09, TZ 2.3)

- Home shows only my latest test (top 3 friends, no tier hint, no streak line, one-sentence empty state). Other tests collapse into one "My other tests (N)" row (`<details>`), each with its date. "Tests I answered" shows 3 rows. Compact season banner has no paragraph.
- Could not reproduce a "something went wrong" error with 4 created tests (guest, fresh DB); owner to say where it appears.

## Hero art from Figma (2026-12-09, TZ 2.3)

- Six rank heroes drawn with Figma AI (file "Davra — Profile heroes"): explorer kid, aviator, laurel knight, crystal warrior, boss, emperor. Exported as SVG, backgrounds removed, cropped to one 6:7 frame (`apps/web/public/heroes/<rank>.svg`). `HeroAvatar` draws a CSS rank-colour tile behind them (`round` for small chips).
- The first Boss came out with red skin; it was recoloured to a natural skin tone in the exported SVG (Figma credits ran out before a redraw).
- The older note above that the art is interim no longer applies.

## Audit pass: errors, tasks, spread, admin gaps (2026-12-09, TZ 2.2, 3, 4.2, 8.2)

- **"Something went wrong" in Xabarlar:** root cause was the client query cache keeping a failed fetch for the whole visit, so one 5xx during a rolling deploy left the screen on an error. `fetchQuery` now retries network/5xx twice, failed entries refetch every 6 s while the screen is open, and the letters inbox shows a quiet "trying again" card instead of an endless skeleton. Test: `letters.spec.ts` (inbox fails, then recovers by itself).
- **Vazifalar (tasks) section:** it existed only as a card inside the profile and disappeared when there were no tasks, so it looked lost. Now `/tasks` always exists (calm empty state), the profile has one "Vazifalar" row with the XP left, the games hub has a tile, the home and prizes teasers link to it. Subscriptions (Telegram channel = checked by the bot, Instagram = honour system, XP only, never a prize) are added by staff in Admin → Vazifalar; sponsors' tasks and Davra's own mandatory channel use the same form. Tests: `progress.spec.ts`.
- **Spread:** every finished BLITZ, SO'Z TOP, MEMORY, IQ and the completed daily challenge now ends with two quiet rows: "How well do your friends know you?" (→ make a test, the core invite loop) and the next game in a fixed cycle (skips games staff switched off). Challenge/duel buttons, share cards and letter-box links already existed.
- **Cut:** regions contest shows the top 5 and folds the other 10 into one row; TAXMIN tile is hidden while no question is open; duplicate "no letters yet" lines in Xabarlar; the "Boshlash" button of the custom question count appears only after a number is typed.
- **Admin gaps closed:** BLITZ and SO'Z TOP question banks (counts + CSV check/apply) and card templates (rename, order, season, on/off) had API but no screen; both are now tabs in Admin → Kontent. Test: `admin.spec.ts`.
- **Verified:** `pnpm verify` (540 API tests), full Playwright run, Railway production runs `main` (#33) on web/api/worker.

## Crashed screens recover themselves (2026-12-10)

- Owner report: Profil and O'yinlar showed "Nimadir xato ketdi" in production. No 5xx or API error was logged on the server and the screens could not be reproduced with fresh guests, Telegram users, all ranks or ru/en, so the cause is on the device (most likely an old page kept open in the Telegram webview across a deploy, whose scripts no longer match the new server).
- `error.tsx`: the first crash reloads the page once (guarded by a 60 s `sessionStorage` stamp, never a loop), the retry button does a full reload, the error goes to the console and Sentry, and a "Technical details" fold shows the message so the next report carries the real cause (`states.errorDetails` in uz/ru/en).
- e2e: `progress.spec.ts` forces a render crash and asserts the message, the details and at most one reload.
- Follow-up from the owner's second report: the "Yutuqlarim" tile in O'yinlar opened the profile (a second door to the bottom-bar Profil) and is removed; the profile's "Do'st chaqirish" no longer jumps to test creation but opens the Telegram share sheet (or the OS share / copy) with the user's secret-letter link, which carries `ref` (TZ 2.2, 3.2). The letter-box share event sent `share`, which the API rejects (400); it now sends `share_click`.

## Secret letters: envelope picture and calendar-day reveal (2026-12-10)

- Owner report: the bot's "you got a secret letter" message came with the summit banner, and a letter that arrived yesterday had no word open today. The bot now sends `apps/web/public/bot/letter.jpg` (envelope) for `letter_received` and `letter_word`; the summit banner stays for prizes, milestones, streak rewards and leagues.
- Word reveal counts Tashkent calendar days (`tashkentDayStart`), so yesterday's letter shows one word from 00:00 today; the 10:00 reminder job selects letters written before today. Unit and integration tests cover both.

## Sign-in survives a restarting API (2026-12-10)

- Owner report: opening the bot showed the guest home first, then switched to the owner's account. The web logs show why: during each deploy `/auth/telegram` and then `/auth/guest` answered 500 for a few seconds, and the session provider read that as "no account" and drew the anonymous home before the retry succeeded.
- `SessionProvider` now treats 5xx and network failures as transient: sign-in retries with waits of 0.6-6 s, then every 5 s, while the skeleton (or the cached profile) stays on screen; a Telegram user never falls back to a guest because the server is restarting, and a cached profile is not wiped by an outage. Real answers (400/401) still end in the anonymous state.
- e2e: `onboarding.spec.ts` fails sign-in with 500 twice and asserts the guest "Boshlash" link never shows.

## The author's result link survives a deploy (2026-12-10)

- Owner report: the bot's "friend climbed your mountain" message, button "See results", opened the test-taking page instead of the results. Web logs: the owner opened `/q/<id>` at 03:46:25 while the API was being replaced (every `/api/v1/*` call answered 500 for ~20 s), and `GET /quizzes/<id>` was one of them. `AnswerFlow` swallowed that error, so the anonymous copy of the test (`isAuthor: false`) stayed on screen for the author.
- `AnswerFlow` now waits for the signed-in answer behind a skeleton (max 6 s, so a friend is never blocked), retries 5xx/network errors with growing waits, and refetches when the session is confirmed (`authReady`), not only when the status changes. `AuthorQuizView` retries its own load and shows a skeleton instead of a blank page.
- Server-rendered public pages (`/q`, `/c`, `/milestone`) tell "missing" from "API unavailable": two short server retries, then a `ServerRefresh` skeleton that re-renders every 2.5 s, instead of "not found" for a real page.
- e2e: `biz.spec.ts` fails the first two `GET /quizzes/<id>` calls with 500 and asserts the author never sees the test and ends on the share screen.
- Root cause of most "old screen, then the real one" reports: every merge replaces the API, and the API cannot start before the old one stops because its uploads volume can only be mounted once (about 20-35 s of 5xx per deploy, plus a slow first sign-in). See `docs/ops.md` → Releases.

## "2027 bashorat" group command (2026-12-15, Q119)

- `/bashorat` (groups and private chats): one positive 2027 prediction per person per chat per day,
  same answer on repeat, a new one tomorrow. Texts in uz, ru and en (`bot/bashorat.ts`, `bot.messages.ts`).
- Buttons: "Predict mine too" (`bs:get`) posts the presser's prediction; a second press that day answers
  privately with an alert. "Add to your group" uses `?startgroup=bashorat`.
- Per-group budget of 12 posts a minute in Redis (`BashoratService`); Redis failure lets the post through.
- Command menu gains `bashorat`; the group welcome mentions it and its first button is the prediction.
- Analytics: `game_started` with `game: bashorat2027` and `chat: group|private`.
- Verify: unit tests `bashorat.test.ts`, `bashorat.service.test.ts`; integration in `test/bot.test.ts`.

## Group games without typing: daily button post and in-chat quiz (2026-12-15, Q120)

- Button quiz (`modules/group-play/group-quiz.service.ts`): "🧠 Start the quiz" button, `/viktorina` or
  `?startgroup=quiz`. Five active BLITZ questions in the starter's language (Uzbek fallback), four answer
  buttons, one answer per person, 30 s per question. When time is up the worker edits the question once:
  right answer, first three names, answer count, buttons removed. Then the next question or a leaderboard
  with "Play again" and "Add to your group". One round per chat at a time, at most 6 an hour.
- Daily post (`group-daily.service.ts`): 18:00 Tashkent, every group/supergroup where the bot is a member,
  buttons only; yesterday's post is deleted; 403 marks the chat kicked/left; group admins can switch it off
  and on with a button. Language follows whoever added the bot.
- New BullMQ queue `group-play` (worker concurrency 8) with jobs `quiz-close` (delayed) and `group-daily`.
- Group welcome, prediction posts and the command menu now offer the quiz.
- Analytics: `game_started` with `game: group_quiz` and `chat: group|private`.
- Verify: unit `group-play/group-quiz.test.ts`; integration in `test/bot.test.ts` (Q120 block).

## Reward for adding Davra to a group (2026-12-15, Q121)

- `group-play/group-rewards.service.ts`: players are noted per group (quiz answers, group predictions), the
  first adder is noted when the bot joins; an hourly `group-rewards` job (group-play queue) awards the prize
  in `group_add.prize` through `PrizeAwardService` with key `group_add:<chatId>`.
- New settings: `group_add.prize` (empty = off), `group_add.min_members` (10), `group_add.min_players` (5),
  `group_add.max_per_month` (3).
- The adder gets a private note on join while a prize is set (uz/ru/en).
- `prizes/prize-award.module.ts`: worker-safe module (award, fraud, voucher assignment) so the worker can award without the admin controllers.
- Verify: integration test "rewards whoever added the bot…" in `test/bot.test.ts`; `test/worker.test.ts` boots the worker.
