import { describe, expect, it } from 'vitest';
import { signInitData, signLoginWidget } from '../../../test/helpers/telegram';
import { type LoginWidgetData, verifyInitData, verifyLoginWidget } from './telegram-auth';

const BOT_TOKEN = '123456:TEST-token';
const NOW = 1_800_000_000;
const DAY = 86_400;

describe('verifyInitData', () => {
  const user = {
    id: 42,
    first_name: 'Ali',
    username: 'ali',
    language_code: 'uz',
    is_premium: true,
  };

  it('accepts correctly signed, fresh data', () => {
    const raw = signInitData(BOT_TOKEN, {
      user,
      auth_date: NOW - 10,
      start_param: 't_abc',
      chat_type: 'private',
    });
    const result = verifyInitData(raw, BOT_TOKEN, DAY, NOW);
    expect(result).toEqual({
      ok: true,
      data: {
        user: {
          id: 42,
          firstName: 'Ali',
          lastName: undefined,
          username: 'ali',
          languageCode: 'uz',
          isPremium: true,
          allowsWriteToPm: false,
          photoUrl: undefined,
        },
        authDate: NOW - 10,
        startParam: 't_abc',
        chatType: 'private',
        chatInstance: undefined,
      },
    });
  });

  it('rejects data signed with another bot token', () => {
    const raw = signInitData('999:other', { user, auth_date: NOW });
    expect(verifyInitData(raw, BOT_TOKEN, DAY, NOW)).toEqual({ ok: false, reason: 'signature' });
  });

  it('rejects a forged user id (client-side tampering)', () => {
    const raw = signInitData(BOT_TOKEN, { user, auth_date: NOW });
    const forged = raw.replace(encodeURIComponent('"id":42'), encodeURIComponent('"id":1'));
    expect(forged).not.toBe(raw);
    expect(verifyInitData(forged, BOT_TOKEN, DAY, NOW)).toEqual({ ok: false, reason: 'signature' });
  });

  it('rejects auth_date older than 24 hours', () => {
    const raw = signInitData(BOT_TOKEN, { user, auth_date: NOW - DAY - 1 });
    expect(verifyInitData(raw, BOT_TOKEN, DAY, NOW)).toEqual({ ok: false, reason: 'expired' });
  });

  it('rejects auth_date far in the future', () => {
    const raw = signInitData(BOT_TOKEN, { user, auth_date: NOW + 3600 });
    expect(verifyInitData(raw, BOT_TOKEN, DAY, NOW)).toEqual({ ok: false, reason: 'expired' });
  });

  it('rejects malformed input and missing user', () => {
    expect(verifyInitData('', BOT_TOKEN, DAY, NOW)).toEqual({ ok: false, reason: 'malformed' });
    expect(verifyInitData('hash=zz&auth_date=1', BOT_TOKEN, DAY, NOW)).toEqual({
      ok: false,
      reason: 'malformed',
    });
    const noUser = signInitData(BOT_TOKEN, { auth_date: NOW });
    expect(verifyInitData(noUser, BOT_TOKEN, DAY, NOW)).toEqual({ ok: false, reason: 'no_user' });
  });
});

describe('verifyLoginWidget', () => {
  it('accepts correctly signed data and rejects tampering', () => {
    const data = signLoginWidget(BOT_TOKEN, {
      id: 7,
      first_name: 'Vali',
      auth_date: NOW,
    }) as unknown as LoginWidgetData;
    expect(verifyLoginWidget(data, BOT_TOKEN, DAY, NOW)).toMatchObject({
      ok: true,
      data: { id: 7, firstName: 'Vali' },
    });
    expect(verifyLoginWidget({ ...data, id: 8 }, BOT_TOKEN, DAY, NOW)).toEqual({
      ok: false,
      reason: 'signature',
    });
  });

  it('does not accept Mini App style keys for the widget', () => {
    // A widget hash computed with the Mini App key derivation must fail.
    const raw = new URLSearchParams(signInitData(BOT_TOKEN, { auth_date: NOW, id: 7 }));
    const data = { id: 7, auth_date: NOW, hash: raw.get('hash')! } as LoginWidgetData;
    expect(verifyLoginWidget(data, BOT_TOKEN, DAY, NOW)).toEqual({
      ok: false,
      reason: 'signature',
    });
  });
});
