// k6 load test: guest sign-up + MEMORY round + completion (TZ 9.5: 500 000 completions/h ≈ 140/s).
// Run against staging only:  k6 run -e BASE=https://staging.example.com infra/load/play.k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';

/** RFC 4122 v4 UUID without a remote import (the API requires a UUID deviceId). */
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

// Staging sets LOAD_TEST_TOKEN on the API; the same value here lifts the per-IP limits for this run.
const LOAD = __ENV.LOAD_TEST_TOKEN ? { 'x-load-test': __ENV.LOAD_TEST_TOKEN } : {};
const BASE = __ENV.BASE || 'http://localhost:4000';

export const options = {
  scenarios: {
    plays: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 500,
      maxVUs: 2000,
      stages: [
        { target: 140, duration: '5m' },
        { target: 140, duration: '30m' },
        { target: 0, duration: '2m' },
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<300'], // TZ 9.5: 95% of requests within 300 ms
    http_req_failed: ['rate<0.01'],
  },
};

const json = {
  jar: new http.CookieJar(),
  headers: { 'Content-Type': 'application/json', ...LOAD },
};

export default function () {
  const guest = http.post(
    `${BASE}/api/v1/auth/guest`,
    JSON.stringify({
      name: `k6-${__VU}-${__ITER}`,
      acceptTerms: true,
      deviceId: uuid(),
      ageGroup: '18_plus',
    }),
    json,
  );
  if (!check(guest, { 'guest 200': (r) => r.status === 200 })) return;
  const auth = {
    jar: new http.CookieJar(),
    headers: {
      'Content-Type': 'application/json',
      ...LOAD,
      Authorization: `Bearer ${guest.json('accessToken')}`,
    },
  };

  const started = http.post(
    `${BASE}/api/v1/games/memory/sessions`,
    JSON.stringify({ params: {} }),
    auth,
  );
  if (!check(started, { 'start 201': (r) => r.status === 201 || r.status === 200 })) return;
  const s = started.json();
  // Solve the board perfectly: pair up equal symbols. The server replays these flips.
  const seen = {};
  const flips = [];
  s.state.symbols.forEach((symbol, index) => {
    if (seen[symbol] === undefined) seen[symbol] = index;
    else flips.push(seen[symbol], index);
  });
  sleep(5); // the server flags rounds faster than 250 ms per card
  const done = http.post(
    `${BASE}/api/v1/games/sessions/${s.sessionId}/complete`,
    JSON.stringify({ token: s.token, submission: { flips } }),
    auth,
  );
  check(done, { 'complete 200': (r) => r.status === 200 || r.status === 201 });
}
