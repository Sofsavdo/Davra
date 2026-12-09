'use client';

import { useTranslations } from 'next-intl';
import { fmtDateTime } from '@/lib/admin';
import { useState } from 'react';
import { useAction, useLoad } from '../admin-hooks';
import { AdminError } from '../admin-error';

// Sellzen connector (TZ 6.2): Sellzen issues the promo codes, Davra only orders and hands them out.

type Tier = 'starter' | 'premium' | 'vip';
const TIERS: Tier[] = ['starter', 'premium', 'vip'];

interface Batch {
  id: string;
  requested: number;
  imported: number;
  reconcileState: 'ok' | 'mismatch' | null;
  partnerRedeemed: number | null;
  partnerConverted: number | null;
  status: 'requested' | 'imported' | 'failed';
  error: string | null;
  createdAt: string;
}
interface Status {
  connector: string | null;
  connectorTier: Tier | null;
  connectorMinStock: number;
  connectorBatchSize: number;
  validityDays: number;
  enabled: boolean;
  batches: Batch[];
}

export function PrizeSellzen({ prizeId, onChanged }: { prizeId: string; onChanged: () => void }) {
  const status = useLoad<Status>(`/prizes/${prizeId}/sellzen`);
  if (!status.data) return <AdminError error={status.error} />;
  return (
    <SellzenForm
      key={`${prizeId}-${status.data.connector}-${status.data.batches[0]?.id ?? ''}`}
      prizeId={prizeId}
      data={status.data}
      onChanged={() => {
        status.reload();
        onChanged();
      }}
    />
  );
}

function SellzenForm({
  prizeId,
  data,
  onChanged,
}: {
  prizeId: string;
  data: Status;
  onChanged: () => void;
}) {
  const t = useTranslations('admin.prizes.sellzen');
  const { run, error } = useAction(onChanged);
  const [tier, setTier] = useState<Tier>(data.connectorTier ?? 'starter');
  const [minStock, setMinStock] = useState(data.connectorMinStock);
  const [batchSize, setBatchSize] = useState(data.connectorBatchSize);
  const [count, setCount] = useState(data.connectorBatchSize);
  const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
  const connected = data.connector === 'sellzen';

  return (
    <div className="stack admin-form-grid">
      <h4>{t('title')}</h4>
      <p className="muted">{t('hint', { days: data.validityDays })}</p>
      {!data.enabled && <p className="error">{t('off')}</p>}
      <AdminError error={error} />
      <label>
        {t('tier')}
        <select value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
          {TIERS.map((x) => (
            <option key={x} value={x}>
              {t(`tiers.${x}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('minStock')}
        <input
          inputMode="numeric"
          value={minStock}
          onChange={(e) => setMinStock(num(e.target.value))}
        />
      </label>
      <label>
        {t('batchSize')}
        <input
          inputMode="numeric"
          value={batchSize}
          onChange={(e) => setBatchSize(num(e.target.value))}
        />
      </label>
      <button
        type="button"
        disabled={!data.enabled || batchSize < 1}
        onClick={() =>
          run('PUT', `/prizes/${prizeId}/sellzen`, { tier, minStock, batchSize }, true)
        }
      >
        {connected ? t('save') : t('connect')}
      </button>
      {connected && (
        <>
          <label>
            {t('orderCount')}
            <input
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(num(e.target.value))}
            />
          </label>
          <button
            type="button"
            disabled={!data.enabled || count < 1 || count > 500}
            onClick={() => run('POST', `/prizes/${prizeId}/sellzen/replenish`, { count }, true)}
          >
            {t('order')}
          </button>
          {data.batches.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>{t('when')}</th>
                  <th>{t('asked')}</th>
                  <th>{t('received')}</th>
                  <th>{t('state')}</th>
                  <th>{t('sync')}</th>
                  <th>{t('usedAtSellzen')}</th>
                  <th>{t('converted')}</th>
                </tr>
              </thead>
              <tbody>
                {data.batches.map((b) => (
                  <tr key={b.id}>
                    <td>{fmtDateTime(b.createdAt)}</td>
                    <td>{b.requested}</td>
                    <td>{b.imported}</td>
                    <td title={b.error ?? undefined}>{t(`states.${b.status}`)}</td>
                    <td>{b.reconcileState ? t(`syncStates.${b.reconcileState}`) : '—'}</td>
                    <td>{b.partnerRedeemed ?? '—'}</td>
                    <td>{b.partnerConverted ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
