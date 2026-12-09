# IQ test: method, limits and how to improve it

Free, no payment, no sign-up wall before the first play. Route `/iq`, game code `iq`, 30 tasks.

## What it measures

Fluid reasoning, quantitative reasoning and spatial ability, the broad abilities of the
Cattell–Horn–Carroll (CHC) model that carry most of the general factor (g) in modern batteries.
No vocabulary or general-knowledge items: they depend on language and schooling, and the test
must work the same in uz, ru and en.

| Kind       | Task                                                                             | CHC ability |
| ---------- | -------------------------------------------------------------------------------- | ----------- |
| `matrix`   | Raven-style 3x3 matrix, bottom-right missing                                     | Gf          |
| `odd`      | Which figure does not belong                                                     | Gf          |
| `analogy`  | A:B as C:? with turn, mirror, fill, size, count                                  | Gf          |
| `number`   | Number series (arithmetic, geometric, second order, interleaved, Fibonacci-like) | Gq          |
| `letter`   | Letter series (steps, alternating, interleaved forward/backward)                 | Gq          |
| `rotation` | Same shape turned, not mirrored (chiral polyominoes)                             | Gv          |

Five levels, one item of every kind per level (6 x 5 = 30), shown easy to hard. Every item is
generated from a seed (`iq-bank.ts`), so tasks differ per play and a duel replays the same seed.
All items are original: the generators follow the public task formats, no copyrighted item
(Raven's, WAIS, ICAR) is copied. ICAR's own licence restricts public redistribution of its items.

## How the score is computed (server only)

- The key stays in `privateState`; the page only gets figures and options. Submission is a list of
  chosen option indexes (`null` = skipped = wrong).
- Scoring: two-parameter logistic item-response model with a guessing floor of 1/options,
  discrimination 1.2, difficulty b = -2.2, -1.1, 0, 1.1, 2.2 for levels 1-5. The ability estimate is
  the expected-a-posteriori value on a grid with a standard normal prior (`iq-scoring.ts`).
- Deviation IQ: IQ = 100 + 15 x theta, clipped to 55-145, with a 95% interval from the posterior and a
  percentile under the normal model. This is the same scale (mean 100, SD 15) used to norm Raven's
  Progressive Matrices and the Wechsler tests.
- Plays with fewer than 10 answers or finished under two minutes are flagged: no XP, no ranking.

## Honest limits (shown to the player)

- Difficulties are **provisional** (set from item construction). Until real play data exists the
  numbers are an estimate on a standard scale, not a norm-referenced clinical IQ. The app says so.
- Only a supervised, individually administered, normed battery (e.g. a WAIS) gives a clinical IQ.
  Nothing here is a certificate, and copy must not call it "official".
- Next step to make the scale empirical: after about 1,000 completed plays, fit item difficulty from
  the per-kind and per-level solve rates (stored in `GameSession.result`), recompute the norms, and
  keep the old constants as version 1. Age norms need a larger sample (Q118).

## Sources

- Deviation-IQ scaling (mean 100, SD 15, normal assumption, population-specific norms): Raven's
  standardisations, e.g. the Italian SPM norming and Flynn's analyses of RPM data.
- CHC theory: Cattell–Horn–Carroll integration of Gf-Gc and Carroll's three-stratum model.
- ICAR (public-domain measure for research): item types matrix reasoning, letter and number series,
  three-dimensional rotation, verbal reasoning; Condon and Revelle, 2014; licence for academic use.

## v2 (owner feedback)

- 25 tasks (5 levels x 5), 9 task kinds dealt from a shuffled bag so the same kind never repeats back to back.
- Compact tasks (no scrolling), progress pips, a short break card between levels.
- Anti-rush: the client sends per-task times; answers under 2.5 s on most tasks, or too few answers, flag the play (`rushed` / `too_few_answers`). A flagged play gets no XP and is excluded from the rating, but the result is still shown with a note.
- Result is a certificate (name, IQ on a 100-mean scale, title band, scale with average 100 and the Einstein ~160 rumour, clearly labelled unverified).
- Rating: `GET /iq/rating` (top 20, best counted result per user, own rank).
