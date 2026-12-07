# Open questions

Each entry: where in the TZ, the problem, and the recommended answer. Until the owner decides,
code follows the **recommended** (most conservative) option and is marked with `// TODO(TZ x.y): Qn`.

Status legend: 🟡 open (working on the recommendation) · ✅ decided · ⛔ blocked (needs owner/lawyer)

| # | TZ | Question | Recommendation | Status |
| --- | --- | --- | --- | --- |
| Q1 | 4.1 | "2 seasonal + 8 from 6 daily sections" is defined only for 10 questions. How are 15/20/10–30 composed? | Keep the 20% seasonal share (rounded, min 2), spread the rest round-robin across the 6 daily sections. Ratio in `game_configs`. | 🟡 |
| Q2 | 4.1 | Quality rule: "70%+ choose one option" — authors' or friends' choices? | Authors' choices (it means the question doesn't differentiate people). The 33–60% target and baseline comparison use friends' answers. Retire only after ≥ 200 friend answers and ≥ 50 author answers. | 🟡 |
| Q3 | 4.1 | Is it the friend's "level/pog‘ona" per correct answer only, or also speed? | Correct answers only; ties ordered by answer time. | 🟡 |
| Q4 | 4.2 | "Only from Telegram friends" — Telegram does not expose a contact/friend list to bots or Mini Apps. | Implement as "only from Telegram-verified users" and label it that way in the UI. | 🟡 |
| Q5 | 4.2 | Unlock "after 3 friends played my BIZ test" — which test, if the user has several? | Any of the user's quizzes; counted as distinct friends across all quizzes. | 🟡 |
| Q6 | 4.2 | Daily word reveal — word order and what counts as a "word" (punctuation, emoji)? | Split on whitespace, reveal in a seeded random order, skip pure-punctuation tokens. | 🟡 |
| Q7 | 3.1, 7.3 | Guest token "bound to IP and device fingerprint": mobile IPs change constantly, so a hard IP binding logs users out. | Device binding is hard; IP is a soft signal used only by anti-fraud scoring. | 🟡 |
| Q8 | 3.1 | Merge rule "the bigger one is kept" — for lists (quizzes, letters) nothing is dropped; for scalars? | Lists: union. XP: journal entries re-pointed (sum). Streak: max. Level: recomputed from XP. Name/avatar/lang: Telegram profile wins. | 🟡 |
| Q9 | 3.1 | Telegram Login Widget needs a domain bound in BotFather; bot deep-link works everywhere. | Implement the bot deep-link flow first (one-time link token, `/start link_<token>`), the widget as a second option. | 🟡 |
| Q10 | 3.2 | `startapp` payload is limited to 64 chars `[A-Za-z0-9_-]`; UUIDs + ref + src don't fit in plain form. | Short public ids (10-char base62) for shareable objects; payload `t_<id>_<ref>_<src1char>` encoded by `packages/shared`. | 🟡 |
| Q11 | 9.6 | Translations "in a table, new language from the admin panel" vs. next-intl JSON files. | JSON files are the source of truth in the repo; the `translations` table holds admin overrides and extra languages; the API serves the merged dictionary and the web caches it. | 🟡 |
| Q12 | 7.1 | AI classifier for suspicious text — which provider? Sending minors' messages to a third party is a legal matter. | Interface + no-op/stub provider now; high-risk detection by dictionary only until the owner picks a provider and the lawyer approves (Q-legal). | ⛔ |
| Q13 | 5, 11 | Web ad network (Monetag-like): which network, which SDK? Control group of ~10%. | Provider-agnostic slot component with a server-decided `ads_control_group` flag; no network script until the owner signs one. | ⛔ |
| Q14 | 6.5, 10.3 | Random draws need a lawyer's approval. | Feature flag `prizes.random_draw_enabled = false`; code path exists with a pre-announced seed and verification. | ⛔ |
| Q15 | 7.2 | Under-18 physical prizes need parental consent — the process is unknown. | Block physical prizes for `13_15` and `16_17` until the lawyer decides. | ⛔ |
| Q16 | 10.1 | Server location (Uzbekistan vs. an approved country). | Infra stays provider-neutral (Docker); decide before staging. | ⛔ |
| Q17 | 5.2 | Paid broadcast mode costs Stars from the bot balance; who tops it up and what's the ceiling? | Off by default; an admin-set daily Stars ceiling; enabling requires a second confirmation. | 🟡 |
| Q18 | 8.1 | TZ §0 says "5 internal roles + sponsor user", §8.1 lists exactly that (6 total) — consistent. Should Campaign Manager also approve invoices/payments? | Finance (invoices, payments) only for Super Admin until decided. | 🟡 |
| Q19 | 9.3 | Prisma cannot declare partitioned tables or CHECK constraints. | Prisma models + hand-written SQL in migrations for partitions, CHECKs, append-only triggers. | ✅ (technical) |
| Q20 | 7.6, 8.2, 11 | Libraries outside the fixed stack are needed: pino, Sentry, PostHog, prom-client, otplib (2FA), exceljs/csv-parse (imports/exports), pdfkit (PDF), AWS S3 SDK, zod, k6. | Approve the list in `docs/architecture.md` §7; each is added only in the milestone that needs it. | 🟡 |
| Q21 | 4.6 | TZ calls the game "DAVRA"; the naming rule renames it "Jonli xona" / `live_room`. | Code: `live_room`; UI: translation key `games.live_room.title` = "Jonli xona". | ✅ |
| Q22 | 2.3 | League "top 5 promoted" — is anyone relegated? How many tiers? | Bottom 5 relegated; 6 tiers; all numbers in settings. | 🟡 |
| Q23 | 2.3 | Streak "a free freeze once a week" — automatic or manual? | Automatic: a missed day uses the weekly freeze if available. | 🟡 |
| Q24 | 4.4 | 3 000 questions and 20 000 words at launch — content is not code. | We ship importers, the format spec and a small seed (≈50 questions / 300 words per language); content editors fill the rest. | 🟡 |
| Q25 | 4.3, 2.3 | "Level" unlock for cards — user level (XP) or object tier (Silver/Gold)? | Both are supported as unlock methods; configured per template. | 🟡 |
| Q26 | 7.5 | "New Telegram accounts by ID range" — heuristic thresholds are unknown. | Table of ID→approx. creation date boundaries in settings; accounts younger than N days (default 30) go to manual review for prizes only. | 🟡 |
| Q27 | 11.3 | The event dictionary must be approved in week 0 as a separate document. | Draft `docs/events.md` in M10 (base events are emitted from M1 on); owner approves. | 🟡 |
| Q28 | 8 | Admin panel and sponsor cabinet inside `apps/web` or separate apps? | Inside `apps/web` as route groups (`/admin`, `/sponsor`) — one deploy; bundles are split per route so the 200 KB budget for the guest page holds. | 🟡 |
| Q29 | 9.1 | Next.js + next-intl for the Telegram Mini App: Telegram's `telegram-web-app.js` script or `@telegram-apps/sdk`? | Official `telegram-web-app.js` script (no npm dependency) plus thin typed wrappers in `apps/web`. | 🟡 |
| Q30 | 1 | Branding: name "Davra" is fixed; logo, colours, domain? | Neutral theme tokens; owner provides the brand later. | 🟡 |
