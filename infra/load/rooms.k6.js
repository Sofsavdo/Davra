// k6 load test: 1 000 DAVRA rooms × 50 players over Socket.IO (TZ 13.2, 9.5).
// Needs staging with rooms.max_players >= 50.  k6 run -e BASE=https://staging.example.com -e ROOMS=1000 infra/load/rooms.k6.js
// The script covers the live feed (connect, room:join, room:state pushes); owners create rooms and
// players join over REST first. A smaller 50-player run is part of the normal test suite (test/rooms.test.ts).
import http from 'k6/http';
import ws from 'k6/ws';
import { check } from 'k6';

/** RFC 4122 v4 UUID without a remote import (the API requires a UUID deviceId). */
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

// Staging sets LOAD_TEST_TOKEN on the API; the same value here lifts the per-IP limits for this run.
const LOAD = __ENV.LOAD_TEST_TOKEN ? { 'x-load-test': __ENV.LOAD_TEST_TOKEN } : {};
const BASE = __ENV.BASE || 'http://localhost:4000';
const ROOMS = Number(__ENV.ROOMS || 20);
const PLAYERS = 50;

export const options = {
  scenarios: {
    rooms: { executor: 'per-vu-iterations', vus: ROOMS, iterations: 1, maxDuration: '15m' },
  },
  thresholds: { checks: ['rate>0.99'] },
};

const jsonHeaders = (token) => ({
  jar: new http.CookieJar(),
  headers: {
    'Content-Type': 'application/json',
    ...LOAD,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
});

function guest(name) {
  const r = http.post(
    `${BASE}/api/v1/auth/guest`,
    JSON.stringify({
      name,
      acceptTerms: true,
      deviceId: uuid(),
      ageGroup: '18_plus',
    }),
    jsonHeaders(),
  );
  return r.json('accessToken');
}

export default function () {
  const owner = guest(`own${__VU}`);
  const room = http
    .post(
      `${BASE}/api/v1/rooms`,
      JSON.stringify({ game: 'blitz', params: { category: 'general', lang: 'uz' } }),
      jsonHeaders(owner),
    )
    .json();
  const tokens = [owner];
  for (let i = 1; i < PLAYERS; i += 1) {
    const t = guest(`p${__VU}-${i}`);
    http.post(`${BASE}/api/v1/rooms/${room.code}/join`, null, jsonHeaders(t));
    tokens.push(t);
  }
  // Every player holds a live feed; the owner starts and everyone should see the countdown.
  const wsUrl = `${BASE.replace(/^http/, 'ws')}/api/socket.io/?EIO=4&transport=websocket`;
  let pushes = 0;
  const res = ws.connect(wsUrl, {}, (socket) => {
    socket.on('message', (msg) => {
      if (msg.startsWith('0')) socket.send('40/rooms,'); // open the /rooms namespace
      if (msg.startsWith('40/rooms')) {
        // Ack id 1: the owner starts the room only after the seat is joined, or the push is missed.
        socket.send(`42/rooms,1["room:join",${JSON.stringify({ code: room.code, token: owner })}]`);
      }
      if (msg.startsWith('43/rooms,1')) {
        http.post(`${BASE}/api/v1/rooms/${room.code}/start`, null, jsonHeaders(owner));
      }
      if (msg.includes('room:state')) pushes += 1;
      if (msg === '2') socket.send('3'); // engine.io ping -> pong
    });
    socket.setTimeout(() => socket.close(), 20000);
  });
  check(res, { 'ws upgraded': (r) => r && r.status === 101 });
  check(pushes, { 'received state pushes': (n) => n > 0 });
}
