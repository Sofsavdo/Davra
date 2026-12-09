// Plain-Node load driver (no k6 needed): each virtual user signs up as a guest and walks the main
// user flows (home reads, quiz answer + leaderboard, BLITZ round, lists). Run against staging only.
// usage: node infra/load/flows.mjs <base-url> <concurrency> <seconds>
// The API must trust one proxy hop (TRUST_PROXY_HOPS=1): each virtual user sends its own
// X-Forwarded-For, so per-IP limits behave as they would for real people.
import { randomUUID } from 'node:crypto';

const [base = 'http://localhost:4000', conc = '50', secs = '60'] = process.argv.slice(2);
const API = `${base}/api/v1`;
const stats = new Map();
let stop = false;

function rec(name, ms, ok) {
  const s = stats.get(name) ?? { t: [], err: 0, codes: {} };
  s.t.push(ms);
  if (ok !== true) {
    s.err += 1;
    s.codes[ok] = (s.codes[ok] ?? 0) + 1;
  }
  stats.set(name, s);
}

async function call(name, method, path, { token, body, ip } = {}) {
  const t0 = performance.now();
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': ip,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = res.headers.get('content-type')?.includes('json')
      ? await res.json()
      : await res.text();
    rec(name, performance.now() - t0, res.ok ? true : res.status);
    return res.ok ? data : null;
  } catch {
    rec(name, performance.now() - t0, 'net');
    return null;
  }
}

const ipOf = () =>
  `10.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}`;
const guest = async (ip) =>
  call('auth/guest', 'POST', '/auth/guest', {
    ip,
    body: { name: 'Load', acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' },
  });

// One author and one published quiz that everyone answers (the viral-link case).
const authorIp = ipOf();
const author = await guest(authorIp);
const created = await call('quiz/create', 'POST', '/quizzes', {
  token: author.accessToken,
  ip: authorIp,
  body: { questionCount: 10 },
});
for (const q of created.questions)
  await call('quiz/choice', 'PUT', `/quizzes/${created.publicId}/questions/${q.position}/choice`, {
    token: author.accessToken,
    ip: authorIp,
    body: { choice: q.position % 4 },
  });
const quiz = await call('quiz/publish', 'POST', `/quizzes/${created.publicId}/publish`, {
  token: author.accessToken,
  ip: authorIp,
});
const QID = quiz.publicId;
stats.clear();

async function vu() {
  while (!stop) {
    const ip = ipOf();
    const g = await guest(ip);
    if (!g) continue;
    const o = { token: g.accessToken, ip };
    await Promise.all([
      call('GET me', 'GET', '/me', o),
      call('GET progress', 'GET', '/progress', o),
      call('GET stats/public', 'GET', '/stats/public', o),
      call('GET daily', 'GET', '/daily?lang=uz', o),
      call('GET seasons/current', 'GET', '/seasons/current', o),
      call('GET me/xp', 'GET', '/me/xp', o),
    ]);
    await call('GET regions', 'GET', '/regions', o);
    await call('GET quiz', 'GET', `/quizzes/${QID}`, o);
    await call('POST quiz answer', 'POST', `/quizzes/${QID}/answers`, {
      ...o,
      body: { choices: Array.from({ length: 10 }, (_, i) => (i * 7 + ip.length) % 4) },
    });
    await call('GET quiz leaderboard', 'GET', `/quizzes/${QID}/leaderboard`, o);
    const s = await call('POST blitz start', 'POST', '/games/blitz/sessions', {
      ...o,
      body: { params: { category: 'logic', lang: 'uz' } },
    });
    if (s) {
      await new Promise((r) => setTimeout(r, 3200));
      await call('POST session complete', 'POST', `/games/sessions/${s.sessionId}/complete`, {
        ...o,
        body: { token: s.token, submission: { answers: [0, 1, 2, 3, 0] } },
      });
    }
    await call('GET me/quizzes', 'GET', '/me/quizzes', o);
    await call('GET me/quizzes/answered', 'GET', '/me/quizzes/answered', o);
  }
}

const started = performance.now();
setTimeout(() => (stop = true), Number(secs) * 1000);
await Promise.all(Array.from({ length: Number(conc) }, vu));
const wall = (performance.now() - started) / 1000;

const pct = (a, p) => a[Math.min(a.length - 1, Math.floor((a.length * p) / 100))];
let total = 0,
  errs = 0;
const rows = [...stats].map(([n, s]) => {
  s.t.sort((a, b) => a - b);
  total += s.t.length;
  errs += s.err;
  return [n, s.t.length, pct(s.t, 50), pct(s.t, 95), pct(s.t, 99), s.err, JSON.stringify(s.codes)];
});
rows.sort((a, b) => b[3] - a[3]);
console.log(
  `conc=${conc} wall=${wall.toFixed(0)}s requests=${total} rps=${(total / wall).toFixed(0)} errors=${errs}`,
);
console.log(
  'route'.padEnd(24),
  'n'.padStart(6),
  'p50'.padStart(7),
  'p95'.padStart(7),
  'p99'.padStart(7),
  'err',
);
for (const [n, c, p50, p95, p99, e, codes] of rows)
  console.log(
    n.padEnd(24),
    String(c).padStart(6),
    p50.toFixed(0).padStart(7),
    p95.toFixed(0).padStart(7),
    p99.toFixed(0).padStart(7),
    e ? `${e} ${codes}` : '',
  );
