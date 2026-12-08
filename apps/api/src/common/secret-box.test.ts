import { describe, expect, it } from 'vitest';
import { encryptSecret } from '../modules/admin/totp';
import { open, seal } from './secret-box';

const PEPPER = 'test-pepper-test-pepper-test-pepper-1234';

describe('secret box', () => {
  it('round-trips a value for its own purpose', () => {
    const sealed = seal('CODE-123', PEPPER, 'voucher-code');
    expect(sealed).not.toContain('CODE-123');
    expect(open(sealed, PEPPER, 'voucher-code')).toBe('CODE-123');
  });

  it('a value sealed for one purpose cannot be opened for another', () => {
    const sealed = seal('CODE-123', PEPPER, 'voucher-code');
    expect(() => open(sealed, PEPPER, 'admin-totp-secret')).toThrow();
    expect(() => open(sealed, PEPPER, 'prize-webhook-secret')).toThrow();
  });

  it('values written before purposes existed (TOTP label) are still readable through `legacy`', () => {
    const old = encryptSecret('OLD-CODE', PEPPER);
    expect(() => open(old, PEPPER, 'voucher-code')).toThrow();
    expect(open(old, PEPPER, 'voucher-code', 'admin-totp-secret')).toBe('OLD-CODE');
  });

  it('a wrong pepper never opens anything', () => {
    const sealed = seal('x', PEPPER, 'voucher-code');
    expect(() => open(sealed, `${PEPPER}!`, 'voucher-code', 'admin-totp-secret')).toThrow();
  });
});
