// k6 load test: guest sign-up + BLITZ round + completion (TZ 9.5: 500 000 completions/h ≈ 140/s).
// Run against staging only:  k6 run -e BASE=https://staging.example.com infra/load/play.k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';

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

const json = { headers: { 'Content-Type': 'application/json' } };

export default function () {
  const guest = http.post(
    `${BASE}/api/v1/auth/guest`,
    JSON.stringify({
      name: `k6-${__VU}-${__ITER}`,
      acceptTerms: true,
      deviceId: `${__VU}-${__ITER}-${Date.now()}`,
      ageGroup: '18_plus',
    }),
    json,
  );
  if (!check(guest, { 'guest 200': (r) => r.status === 200 })) return;
  const auth = {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${guest.json('accessToken')}`,
    },
  };

  const started = http.post(
    `${BASE}/api/v1/games/blitz/sessions`,
    JSON.stringify({ params: { category: 'logic', lang: 'uz' } }),
    auth,
  );
  if (!check(started, { 'start 201': (r) => r.status === 201 || r.status === 200 })) return;
  sleep(7); // a short but believable BLITZ round (faster ones are flagged too_fast)
  const s = started.json();
  const done = http.post(
    `${BASE}/api/v1/games/sessions/${s.sessionId}/complete`,
    JSON.stringify({ token: s.token, submission: { answers: [0, 1, 2, 3, 0] } }),
    auth,
  );
  check(done, { 'complete 200': (r) => r.status === 200 || r.status === 201 });
}
