import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import {
  E2E_ADMIN_EMAIL,
  E2E_ADMIN_PASSWORD,
  E2E_DATABASE_URL,
  E2E_REDIS_URL,
  E2E_SPONSOR_EMAIL,
  E2E_SPONSOR_PASSWORD,
  E2E_STAFF_EMAIL,
  E2E_STAFF_PASSWORD,
} from '../playwright.config';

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
  const cwd = resolve(__dirname, '../../api');
  // The bootstrap admin is created only when no staff exist, so start every run from none.
  // audit_logs is append-only (row triggers), but TRUNCATE skips them.
  execFileSync(
    'node',
    [
      '-e',
      `const {Client}=require('pg');(async()=>{const c=new Client({connectionString:process.env.DATABASE_URL.replace(/\\?schema=.*$/,'')});await c.connect();await c.query('TRUNCATE admin_users, audit_logs, campaign_events, campaigns, sponsors CASCADE');await c.end();})().catch((e)=>{console.error(e);process.exit(1);});`,
    ],
    { cwd, env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: 'inherit' },
  );
  execFileSync('node', ['dist/seed/seed.js'], {
    cwd,
    env: {
      ...process.env,
      DATABASE_URL: E2E_DATABASE_URL,
      ADMIN_BOOTSTRAP_EMAIL: E2E_ADMIN_EMAIL,
      ADMIN_BOOTSTRAP_PASSWORD: E2E_ADMIN_PASSWORD,
    },
    stdio: 'inherit',
  });
  execFileSync('node', [resolve(__dirname, 'seed-sponsor.js')], {
    cwd,
    env: {
      ...process.env,
      DATABASE_URL: E2E_DATABASE_URL,
      E2E_SPONSOR_EMAIL,
      E2E_SPONSOR_PASSWORD,
      E2E_STAFF_EMAIL,
      E2E_STAFF_PASSWORD,
    },
    stdio: 'inherit',
  });
}
