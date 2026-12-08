# Partner games — integration guide (TZ 4.8)

Davra shows a partner's HTML5 game in a sandboxed iframe. The partner's **server** reports the score; the browser never does.

## What the partner gives Davra (admin → Kontent → "Hamkor o‘yinlar")

- A game page URL (`https://…`, no credentials). Its origin is the only origin Davra trusts for messages.
- An **Ed25519 public key** in PEM. Davra stores only the public key, so no shared secret is kept on our side.
- Licence window, ad-rights note, XP per play, score ceiling (`max_score`) and the shortest believable play (`min_duration_ms`).
  A game is shown only while it is switched on and inside its licence window; an expired licence hides it by itself.

Generate a key pair (partner keeps the private key):

```bash
openssl genpkey -algorithm ed25519 -out private.pem
openssl pkey -in private.pem -pubout -out public.pem
```

## Flow

1. The player opens `/games/<code>`. Davra creates a session and loads
   `https://partner.example/game?davra_session=<sessionId>` in an iframe with
   `sandbox="allow-scripts allow-same-origin"` and `referrerpolicy="no-referrer"`. The session id is opaque: no name, id or token of the player is sent.
2. The game plays. When it ends, the partner's backend calls Davra:

   `POST /api/v1/external-games/<code>/callback`

   ```json
   { "sessionId": "<davra_session>", "score": 420, "signature": "<base64>" }
   ```

   The signature is Ed25519 over the UTF-8 string `davra:<code>:<sessionId>:<score>`:

   ```bash
   printf 'davra:ball-run:SESSION:420' | openssl pkeyutl -sign -inkey private.pem -rawin | base64
   ```

3. Davra verifies the signature, range-checks the score, writes XP once and answers `{ "ok": true, "repeated": false }`.
   A repeat of the same call answers `repeated: true` and changes nothing (idempotent). A different score for a finished session is ignored.
4. Optionally the game page may `window.parent.postMessage({ type: 'davra:finished' }, '*')`; the player's page then asks Davra for the outcome at once instead of waiting for the next poll. This message carries no score and is never used for scoring.

## Rules Davra enforces

- Only the signed callback can finish a session; the player's own session token is refused (`SESSION_SERVER_ONLY`).
- A score above `max_score`, or a play shorter than `min_duration_ms`, is flagged: no XP and out of rankings (TZ 7.4).
- A callback signed for another game, for an unknown session, or with a bad signature gets one answer: `401 CALLBACK_REJECTED`.
- A session lives one hour; later callbacks get `410 SESSION_EXPIRED`.
- Callbacks are rate limited per IP (600/min).
