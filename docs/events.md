# Analytics event dictionary (TZ 11.3, Q27)

Draft for owner approval. Names are stable: dashboards and PostHog depend on them. Events live in the partitioned table
`analytics_events` (monthly partitions, created ahead by the worker job `analytics-partitions`) and are forwarded to PostHog when
`POSTHOG_API_KEY` is set. `props` never holds names, free text, Telegram ids or emails; the PostHog `distinct_id` is the internal user id.

| Event            | Emitted by           | When                                                                                         | Props                                                    |
| ---------------- | -------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `signup`         | server (auth)        | A new profile is created (guest name step or first Telegram sign-in)                         | `referred` (bool); `src` column holds the traffic source |
| `app_open`       | browser, whitelisted | Once per person per local day after the session is restored                                  | `platform` is `web` or `miniapp`                         |
| `share_click`    | browser, whitelisted | Reserved for share buttons (the funnel itself is in `share_events`)                          | `src`                                                    |
| `game_started`   | server (game engine) | A game session is created; also a `/bashorat` prediction (Q119) or a group quiz round (Q120) | `game` (`bashorat2027` and `group_quiz` add `chat`)      |
| `game_completed` | server (game engine) | A session is finished for the first time                                                     | `game`, `suspicious`                                     |

Loop funnels (share → open → play → create) are read from `share_events` (`objectType` × `event`); they are not duplicated here.

## Definitions used by the dashboards (TZ 11, `/admin` → Analitika)

- **DAU / WAU / MAU:** `users.last_active_at` within 1 / 7 / 30 days (Dashboard section).
- **North Star:** distinct creators who, in the last 7 days, got answers from at least 3 different other people on their own quiz,
  letter box or duel. Cards are not counted yet (no per-viewer record exists for them).
- **K-factor (daily / weekly):** `referred signups / active users`. Referred signups are new profiles with `signup_ref_user_id` set;
  active users are distinct users with an `app_open` in the period. A simple "new users per active user" form of K, reported with both parts.
- **Retention D1 / D7 / D30:** of profiles created at least N days ago (Tashkent days, last 70 days), the share with an `app_open` exactly
  N days after sign-up.
- **Games:** per game, sessions started, completed, completion rate, average duration, flagged plays.
- **Duel acceptance:** plays by someone other than the creator / duels created.
- **Room average players:** members per finished room.

Events start being stored at deploy time, so retention and K-factor are empty until `app_open` data accumulates.
