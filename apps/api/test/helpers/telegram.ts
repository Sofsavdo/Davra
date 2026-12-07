import { createHash, createHmac } from 'node:crypto';

/** Builds Mini App initData signed exactly as Telegram does, for tests. */
export function signInitData(
  botToken: string,
  fields: { user?: Record<string, unknown>; auth_date?: number; [key: string]: unknown },
): string {
  const params = new URLSearchParams();
  const authDate = fields.auth_date ?? Math.floor(Date.now() / 1000);
  for (const [key, value] of Object.entries({ ...fields, auth_date: authDate })) {
    if (value === undefined) continue;
    params.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  const checkString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', createHmac('sha256', secret).update(checkString).digest('hex'));
  return params.toString();
}

/** Builds Login Widget data signed exactly as Telegram does, for tests. */
export function signLoginWidget(botToken: string, data: Record<string, string | number>) {
  const checkString = Object.entries(data)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHash('sha256').update(botToken).digest();
  return { ...data, hash: createHmac('sha256', secret).update(checkString).digest('hex') };
}
