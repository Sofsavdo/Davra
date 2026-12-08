# Entry flows: Instagram, Telegram bot, channels, groups (TZ 2.2, 3.2, 5.1)

Status of how people reach Davra and what happens next. "Tested" means an automated test exists;
nothing here has been verified against the real Telegram or Instagram (sandbox cannot reach them).

## 1. Instagram (story / bio / DM link)

- Link: `https://<web>/[locale/]q/<publicId>?ref=<authorPublicId>&src=i...` (`quizWebLink`, `src=instagram`).
- The friend lands on the web page, answers **without login or gate** (CLAUDE.md rule). Tested: `e2e/biz.spec.ts`.
- Only after the answer do they see the result, the author's mountain and "make your own test" (gate only there).
- Share card for the story is a PNG from `/card/quiz/<id>/story` (tested, < 300 ms).
- Gap: Instagram's in-app browser is not tested; cookies/localStorage may be partitioned. If the guest
  session cannot be stored the answer still posts but the guest cannot resume later (Q-open).
- Gap: Instagram follow offer (TZ 5.1) is only an offer, never a reward (tested: `instagram.test.ts`).

## 2. Telegram bot

- `t.me/<bot>?start=<payload>`; payload = `<kind>_<id>[_<ref>[_<src>]]` (`@davra/shared` codec).
- `/start` (private chat) routes by kind to a **`web_app` button** with `ref`/`src`:
  quiz (only if published), letter box, duel, group challenge, prize (opens `/prizes`), `create`, `link_<token>`.
  Unknown or unpublished payloads fall back to the welcome message with the language row.
  Tested: `test/bot.test.ts` (this pass added duel/group/prize and the fallback).
- Bug fixed in this pass: a prize payload used a `?start=` URL button that led straight back to the same
  bot message (loop). It now opens the Mini App.
- Direct Mini App open (`t.me/<bot>/<app>?startapp=<payload>`): `StartParamRouter` → `startParamRoute()`
  now handles quiz, letter box, duel and group challenge (was quiz and letter box only). Unit-tested.
- Inline mode: sender's own tests with their `ref` (tested).
- Language: stored per user; the bot never trusts Telegram's `language_code` for the choice.

## 3. Telegram channels

- Channel posts (`channel-posts` module): admin-composed posts with a deep link button; the click goes to the
  bot `?start=` form with `src=channel` (`c`). Tested in `channel-posts.test.ts`.
- Channel gate (TZ 5.1): only before **creating** one's own content in the Mini App, never for guests, the web or
  the friend quiz flow; fail-open when the check fails; positive answer cached 30 min; max 2 channels;
  closed channels accept a join request as passed; re-check after 24 h / 7 d. Tested: `gate.test.ts`.

## 4. Telegram groups

- Bot added to a group → `my_chat_member` tracked (tested). Privacy mode: the bot reads only commands.
- `/start` in a group answers `groupHello` with a plain URL button (web_app buttons only work in private chats).
- `/challenge` in a group starts a group challenge (`group-challenges`), posts one card, edited at most once per
  30 s, 20 messages/min per group limit, `retry_after` honoured. Tested: `group-challenges.test.ts`.
- Members open the challenge via `g_<id>` → bot private chat → web_app `/g/<id>?src=group`.
  Gap: a member who never pressed Start in the bot cannot receive messages from it; the flow therefore goes
  group card button → bot `?start=g_...` → web_app (two taps). Accepted for now.

## 5. What is still unverified (needs the real services)

1. A real Telegram round trip (webhook, `web_app` button, initData) on production.
2. Instagram in-app browser behaviour.
3. Group card edit rate under real load.
4. Mini App short name (BotFather) for direct `startapp` links; until set, `?start=` links are used.
