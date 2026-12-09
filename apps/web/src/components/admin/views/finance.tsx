'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { can, fmtDate } from '@/lib/admin';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { TotpHint, Collapsible } from '../admin-ui';

// finance (TZ 8.2.10)

interface InvoiceRow {
  id: string;
  number: string;
  sponsorName: string;
  campaignName: string;
  amountUzs: number;
  paidUzs: number;
  balanceUzs: number;
  status: string;
  overdue: boolean;
  dueAt: string;
}

interface FinanceSummary {
  sponsors: {
    sponsorId: string;
    sponsorName: string;
    invoicedUzs: number;
    paidUzs: number;
    debtUzs: number;
    overdueUzs: number;
  }[];
  totals: { invoicedUzs: number; paidUzs: number; debtUzs: number; overdueUzs: number };
}

const uzs = (n: number) => `${n.toLocaleString('ru-RU')} UZS`;

export function Finance() {
  const t = useTranslations('admin.finance');
  const tn = useTranslations('admin.nav');
  const { me } = useAdmin();
  const canWrite = can(me, 'finance.write');
  const invoices = useLoad<{ items: InvoiceRow[] }>('/finance/invoices');
  const invoicesPaged = usePaged(invoices.data?.items ?? []);
  const summary = useLoad<FinanceSummary>('/finance/summary');
  const debtorsPaged = usePaged(summary.data?.sponsors ?? []);
  const campaigns = useLoad<{ id: string; name: string }[]>(
    can(me, 'campaigns.read') ? '/campaigns?status=approved' : null,
  );
  const reload = () => {
    invoices.reload();
    summary.reload();
    campaigns.reload();
  };
  const { run, error: actionError } = useAction(reload);
  const [campaignId, setCampaignId] = useState('');
  const [paying, setPaying] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank_transfer');
  const [reference, setReference] = useState('');

  return (
    <section className="stack admin-section">
      <h2>{tn('finance')}</h2>
      <AdminError error={invoices.error ?? summary.error ?? actionError} />
      {summary.data && (
        <dl className="admin-kv" aria-label={t('summary')}>
          {Object.entries(summary.data.totals).map(([key, value]) => (
            <div key={key}>
              <dt>{t(`totals.${key}`)}</dt>
              <dd>{uzs(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      <Table
        head={[
          t('sponsor'),
          t('totals.invoicedUzs'),
          t('totals.paidUzs'),
          t('totals.debtUzs'),
          t('totals.overdueUzs'),
        ]}
      >
        {debtorsPaged.rows.map((s) => (
          <tr key={s.sponsorId}>
            <td>{s.sponsorName}</td>
            <td>{uzs(s.invoicedUzs)}</td>
            <td>{uzs(s.paidUzs)}</td>
            <td>{uzs(s.debtUzs)}</td>
            <td>{uzs(s.overdueUzs)}</td>
          </tr>
        ))}
      </Table>
      <Pager {...debtorsPaged.pager} />

      <Table
        head={[
          t('number'),
          t('sponsor'),
          t('campaign'),
          t('amount'),
          t('balance'),
          t('dueAt'),
          t('status'),
          '',
        ]}
      >
        {invoicesPaged.rows.map((i) => (
          <tr key={i.id}>
            <td>{i.number}</td>
            <td>{i.sponsorName}</td>
            <td>{i.campaignName}</td>
            <td>{uzs(i.amountUzs)}</td>
            <td>{uzs(i.balanceUzs)}</td>
            <td>{fmtDate(i.dueAt)}</td>
            <td>{i.overdue ? t('overdue') : t(`statuses.${i.status}`)}</td>
            <td>
              {canWrite && i.status === 'issued' && (
                <>
                  <button
                    className="link-button"
                    onClick={() => setPaying(paying === i.id ? null : i.id)}
                  >
                    {t('recordPayment')}
                  </button>
                  {i.paidUzs === 0 && (
                    <button
                      className="link-button"
                      onClick={() => run('POST', `/finance/invoices/${i.id}/cancel`)}
                    >
                      {t('cancel')}
                    </button>
                  )}
                </>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Pager {...invoicesPaged.pager} />

      {canWrite && paying && (
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(
              'POST',
              `/finance/invoices/${paying}/payments`,
              {
                amountUzs: Number(amount),
                method,
                ...(reference ? { reference } : {}),
                idempotencyKey: crypto.randomUUID(),
              },
              true,
            );
            if (ok) {
              setPaying(null);
              setAmount('');
              setReference('');
            }
          }}
        >
          <h3>{t('recordPayment')}</h3>
          <TotpHint>{t('needsCode')}</TotpHint>
          <label>
            {t('paymentAmount')}
            <input
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
              required
            />
          </label>
          <label>
            {t('method')}
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="bank_transfer">{t('methods.bank_transfer')}</option>
              <option value="cash">{t('methods.cash')}</option>
              <option value="other">{t('methods.other')}</option>
            </select>
          </label>
          <label>
            {t('reference')}
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={120}
            />
          </label>
          <button type="submit">{t('save')}</button>
        </form>
      )}

      {canWrite && (
        <Collapsible label={t('issue')}>
          <form
            className="card stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run('POST', '/finance/invoices', { campaignId })) setCampaignId('');
            }}
          >
            <label>
              {t('campaign')}
              <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} required>
                <option value="">—</option>
                {(campaigns.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">{t('issue')}</button>
          </form>
        </Collapsible>
      )}

      <div className="admin-toolbar">
        <a className="link-button" href="/api/v1/admin/finance/export.csv?kind=invoices">
          {t('exportInvoices')}
        </a>
        <a className="link-button" href="/api/v1/admin/finance/export.csv?kind=payments">
          {t('exportPayments')}
        </a>
      </div>
    </section>
  );
}
