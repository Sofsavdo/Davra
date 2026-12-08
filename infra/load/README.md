# Load tests (TZ 9.5, 13.2, 13.3, M11.1)

These are [k6](https://k6.io) scripts. k6 is a developer tool, not a dependency; install it on the machine that runs the test.
**Run them against staging only.** They create real guest accounts and rooms.

| Script        | Target                                                           | Pass                                          |
| ------------- | ---------------------------------------------------------------- | --------------------------------------------- |
| `play.k6.js`  | ~140 game completions/s (500 000/h) from guest sign-up to result | p95 < 300 ms, errors < 1 %                    |
| `rooms.k6.js` | 1 000 rooms × 50 players, live feed over Socket.IO               | > 99 % checks, every player gets state pushes |

Already covered in the normal test suite: one 50-player room end to end (`apps/api/test/rooms.test.ts`).
Not covered by a script yet: the 2 M-row broadcast queue (needs a seeded recipient table; see `docs/ops.md`).
Watch `GET /api/v1/metrics` (queue depth, request latency) and Railway metrics while a test runs.
