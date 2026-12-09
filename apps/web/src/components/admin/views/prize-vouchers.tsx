'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { can } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { AdminError } from '../admin-error';
import { TotpHint } from '../admin-ui';

interface VoucherRow {
  id: string;
  status: string;
  user: { publicId: string; displayName: string } | null;
  assignedAt: string | null;
  claimBy: string | null;
  expiresAt: string | null;
}

const STATUSES = ['', 'available', 'assigned', 'delivered', 'redeemed', 'expired', 'revoked'];

/** Vouchers of one prize: where each one is, with "mark used" and "revoke" (2FA + reason). */
export function PrizeVouchers({ prizeId, onChanged }: { prizeId: string; onChanged: () => void }) {
  const t = useTranslations('admin.prizes');
  const { me } = useAdmin();
  const canWrite = can(me, 'prizes.write');
  const [status, setStatus] = useState('');
  const list = useLoad<{ items: VoucherRow[] }>(
    `/prizes/${prizeId}/vouchers${status ? `?status=${status}` : ''}`,
  );
  const vouchersPaged = usePaged(list.data?.items ?? []);
  const { run, error } = useAction(() => {
    list.reload();
    onChanged();
  });
  const [revoking, setRevoking] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');

  return (
    <div className="stack">
      <h4>{t('vouchers')}</h4>
      <AdminError error={list.error ?? error} />
      <label>
        {t('status')}
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s ? t(`voucherStatuses.${s}`) : t('allStatuses')}
            </option>
          ))}
        </select>
      </label>
      <Table head={[t('status'), t('holder'), t('claimBy'), t('expires'), '']}>
        {vouchersPaged.rows.map((v) => (
          <tr key={v.id}>
            <td>{t(`voucherStatuses.${v.status}`)}</td>
            <td>{v.user ? `${v.user.displayName} (${v.user.publicId})` : '—'}</td>
            <td>{date(v.claimBy)}</td>
            <td>{date(v.expiresAt)}</td>
            <td>
              {canWrite && v.status === 'delivered' && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/vouchers/${v.id}/redeem`)}
                >
                  {t('markUsed')}
                </button>
              )}
              {canWrite && ['available', 'assigned', 'delivered'].includes(v.status) && (
                <button
                  className="link-button"
                  onClick={() => setRevoking(revoking === v.id ? null : v.id)}
                >
                  {t('revoke')}
                </button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Pager {...vouchersPaged.pager} />
      {revoking && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('POST', `/vouchers/${revoking}/revoke`, { reason }, true)) {
              setRevoking(null);
              setReason('');
            }
          }}
        >
          <TotpHint>{t('needsCode')}</TotpHint>
          <label>
            {t('reason')}
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={3}
              maxLength={120}
              required
            />
          </label>
          <button type="submit">{t('revoke')}</button>
        </form>
      )}
    </div>
  );
}
