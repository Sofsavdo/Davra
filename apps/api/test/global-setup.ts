import { execSync } from 'node:child_process';

/** Applies migrations to the test database once per run. */
export default function setup(): void {
  execSync('pnpm exec prisma migrate deploy', { stdio: 'pipe', env: process.env });
}
