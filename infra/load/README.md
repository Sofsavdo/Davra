# Load tests (TZ 9.5, 13.2, 13.3, M11.1)

These are [k6](https://k6.io) scripts. k6 is a developer tool, not a dependency; install it on the machine that runs the test.
**Run them against staging only.** They create real guest accounts and rooms.

| Script        | Target                                                                          | Pass                                          |
| ------------- | ------------------------------------------------------------------------------- | --------------------------------------------- |
| `smoke.k6.js` | 1 minute: 20 health checks/s plus a few guest sign-ups (safe anywhere)          | p95 < 300 ms, errors < 1 %                    |
| `play.k6.js`  | ~140 game completions/s (500 000/h) from guest sign-up to a solved MEMORY board | p95 < 300 ms, errors < 1 %                    |
| `rooms.k6.js` | 1 000 rooms × 50 players, live feed over Socket.IO                              | > 99 % checks, every player gets state pushes |

| Script        | Target                                                                                       | Pass                                                                       |
| ------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `play.k6.js`  | ~140 BLITZ completions/s (500 000/h) from guest sign-up to result                            | p95 < 300 ms, errors < 1 %                                                 |
| `rooms.k6.js` | 1 000 rooms × 50 players, live feed over Socket.IO                                           | > 99 % checks, every player gets state pushes                              |
| `flows.mjs`   | Plain Node (no k6): guest sign-up, home reads, quiz answer + leaderboard, BLITZ round, lists | 0 errors, no lock waits in the Postgres log (`log_min_duration_statement`) |

Already covered in the normal test suite: one 50-player room end to end (`apps/api/test/rooms.test.ts`).
Not covered by a script yet: the 2 M-row broadcast queue (needs a seeded recipient table; see `docs/ops.md`).
Watch `GET /api/v1/metrics` (queue depth, request latency) and Railway metrics while a test runs.

## Running them

1. Install k6 on a separate machine (not the API host).
2. On **staging only**, set `LOAD_TEST_TOKEN` (24+ random characters) on the API. One load generator is one IP, so without it the per-IP limits (for example 300 guest sign-ups per hour) stop the test. Pass the same value to k6: `-e LOAD_TEST_TOKEN=...`. Leave it empty in production: the bypass is then off. Per-user limits stay active.
3. `k6 run -e BASE=https://staging... infra/load/smoke.k6.js` first, then `play.k6.js`, then `rooms.k6.js -e ROOMS=1000`.

## What the first real run found (2026-12-08, one machine, 30 virtual users)

- The scripts had never run: the guest body needed a UUID `deviceId`, the sessions used a game that does not exist, and k6's shared cookie jar made every guest the room owner. All fixed.
- A real bug: completing a game read the game settings on a second database connection while holding a transaction. Under load every pooled connection was held by a waiting transaction and 7 % of completions failed after 5 s. Settings are now read before the transaction and the pool size is `DB_POOL_MAX` (default 20).
- 50 players x 2 rooms receive live `room:state` pushes. Per-IP limits matter for real users too: mobile operators share IP addresses, so watch `RATE_LIMITED` responses from `auth.guest` after launch.
