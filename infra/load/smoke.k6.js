// k6 smoke test: a minute of realistic reads plus a few guest sign-ups. Safe to run against any
// environment, including production (it creates only a handful of guest accounts).
//   k6 run -e BASE=https://davra.uz infra/load/smoke.k6.js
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
    readers: {
      executor: 'constant-arrival-rate',
      rate: 20,
      timeUnit: '1s',
      duration: '1m',
      preAllocatedVUs: 20,
      maxVUs: 100,
    },
    guests: {
      executor: 'per-vu-iterations',
      vus: 3,
      iterations: 2,
      maxDuration: '1m',
      exec: 'guest',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const res = http.get(`${BASE}/api/v1/health`);
  check(res, { 'health 200': (r) => r.status === 200 && r.json('status') === 'ok' });
}

export function guest() {
  const r = http.post(
    `${BASE}/api/v1/auth/guest`,
    JSON.stringify({
      name: `k6-smoke-${__VU}-${__ITER}`,
      acceptTerms: true,
      deviceId: uuid(),
      ageGroup: '18_plus',
    }),
    { jar: new http.CookieJar(), headers: { 'Content-Type': 'application/json', ...LOAD } },
  );
  check(r, { 'guest 200': (x) => x.status === 200 && !!x.json('accessToken') });
  sleep(1);
}
