import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import { E2E_DATABASE_URL, E2E_REDIS_URL } from '../playwright.config';

/** FLUSHDB on the e2e Redis database over raw RESP (no Redis client dependency in the web app). */
function flushRedis(url: string): Promise<void> {
  const { hostname, port, pathname } = new URL(url);
  const db = pathname.replace('/', '') || '0';
  return new Promise((done, fail) => {
    const socket = connect(Number(port || 6379), hostname, () => {
      socket.write(`SELECT ${db}\r\nFLUSHDB\r\n`);
    });
    let reply = '';
    socket.on('data', (chunk) => {
      reply += chunk.toString();
      if ((reply.match(/\r\n/g) ?? []).length >= 2) {
        socket.end();
        if (reply.includes('-ERR')) fail(new Error(reply));
        else done();
      }
    });
    socket.on('error', fail);
  });
}

/**
 * The BIZ flow needs a question bank: run the idempotent API seed against the e2e database.
 * Rate-limit counters from earlier runs are cleared so every run starts from the same state.
 */
export default async function globalSetup(): Promise<void> {
  await flushRedis(E2E_REDIS_URL);
  execFileSync('node', ['dist/seed/seed.js'], {
    cwd: resolve(__dirname, '../../api'),
    env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
    stdio: 'inherit',
  });
}
