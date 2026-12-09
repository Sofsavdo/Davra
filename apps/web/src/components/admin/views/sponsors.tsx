'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { can, uploadFile } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { TotpHint } from '../admin-ui';

interface SponsorRow {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  contractFile: string | null;
  contractUntil: string | null;
  createdAt: string;
}
interface CampaignRow {
  id: string;
  name: string;
  format: string;
  status: string;
  quantity: number;
  unit: string;
  priceUzs: number;
  startsAt: string;
  endsAt: string;
  creative: { title?: string; text?: string; imageUrl?: string; linkUrl?: string };
  sponsor: { id: string; name: string };
}
interface PriceRow {
  format: string;
  unit: string;
  unitPriceUzs: number;
  minQuantity: number;
  active: boolean;
}

type Tab = 'campaigns' | 'sponsors' | 'prices';
const SPONSOR_STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;

/** "Homiylar va reklama": applications, campaign review, contracts and the price list (TZ 5.3, 8.2.4). */
export function Sponsors() {
  const t = useTranslations('admin.sponsors');
  const { me } = useAdmin();
  const [tab, setTab] = useState<Tab>('campaigns');
  const tabs: Tab[] = [
    'campaigns',
    'sponsors',
    ...(can(me, 'campaigns.read') ? (['prices'] as Tab[]) : []),
  ];
  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <p className="hint">{t('hint')}</p>
      <div className="row">
        {tabs.map((x) => (
          <button
            key={x}
            type="button"
            className={x === tab ? 'tab on' : 'tab'}
            onClick={() => setTab(x)}
          >
            {t(`tabs.${x}`)}
          </button>
        ))}
      </div>
      {tab === 'campaigns' && <CampaignReview canWrite={can(me, 'campaigns.write')} />}
      {tab === 'sponsors' && <SponsorList canWrite={can(me, 'sponsors.write')} />}
      {tab === 'prices' && <Prices canWrite={can(me, 'campaigns.write')} />}
    </section>
  );
}

function CampaignReview({ canWrite }: { canWrite: boolean }) {
  const t = useTranslations('admin.sponsors');
  const [status, setStatus] = useState('submitted');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const list = useLoad<CampaignRow[]>(`/campaigns?status=${status}`);
  const { run, error } = useAction(list.reload);
  const paged = usePaged(list.data ?? [], 10);
  const decide = (id: string, decision: 'approve' | 'return' | 'reject') =>
    run('POST', `/campaigns/${id}/decide`, { decision, note: notes[id] || undefined }, true);
  return (
    <div className="stack">
      <AdminError error={list.error ?? error} />
      <label>
        {t('statusFilter')}
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {['submitted', 'approved', 'active', 'paused', 'finished', 'returned', 'rejected'].map(
            (s) => (
              <option key={s} value={s}>
                {t(`campaignStatuses.${s}`)}
              </option>
            ),
          )}
        </select>
      </label>
      {list.data && list.data.length === 0 && <p className="hint">{t('noCampaigns')}</p>}
      {status === 'submitted' && canWrite && list.data && list.data.length > 0 && (
        <TotpHint>{t('confirmNote')}</TotpHint>
      )}
      <Table head={[t('campaign'), t('creative'), t('period'), t('amount'), '']}>
        {paged.rows.map((c) => (
          <tr key={c.id}>
            <td>
              {c.name}
              <br />
              <span className="hint">
                {c.sponsor.name} · {t(`formats.${c.format}`)}
              </span>
            </td>
            <td>
              <strong>{c.creative.title}</strong>
              <br />
              {c.creative.text}
              {c.creative.imageUrl && (
                <img
                  src={c.creative.imageUrl}
                  alt=""
                  style={{ display: 'block', maxWidth: 160, marginTop: 6 }}
                />
              )}
            </td>
            <td>
              {new Date(c.startsAt).toLocaleDateString()} –{' '}
              {new Date(c.endsAt).toLocaleDateString()}
            </td>
            <td>
              {c.quantity} · {new Intl.NumberFormat('en-US').format(c.priceUzs).replace(/,/g, ' ')}{' '}
              {t('som')}
            </td>
            <td>
              {status === 'submitted' && canWrite && (
                <div className="stack">
                  <input
                    placeholder={t('notePlaceholder')}
                    value={notes[c.id] ?? ''}
                    maxLength={300}
                    onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })}
                  />
                  <div className="row">
                    <button type="button" onClick={() => decide(c.id, 'approve')}>
                      {t('approve')}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => decide(c.id, 'return')}
                    >
                      {t('return')}
                    </button>
                    <button
                      type="button"
                      className="link-button danger"
                      onClick={() => decide(c.id, 'reject')}
                    >
                      {t('reject')}
                    </button>
                  </div>
                </div>
              )}
              {(status === 'active' || status === 'paused') && canWrite && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    run('POST', `/campaigns/${c.id}/${status === 'active' ? 'pause' : 'resume'}`)
                  }
                >
                  {t(status === 'active' ? 'pause' : 'resume')}
                </button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Pager {...paged.pager} />
    </div>
  );
}

function SponsorList({ canWrite }: { canWrite: boolean }) {
  const t = useTranslations('admin.sponsors');
  const [status, setStatus] = useState<string>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [uploadError, setUploadError] = useState<unknown>(null);
  const list = useLoad<SponsorRow[]>(`/sponsors?status=${status}`);
  const { run, error } = useAction(list.reload);
  const paged = usePaged(list.data ?? [], 10);
  const decide = (id: string, decision: string) =>
    run('POST', `/sponsors/${id}/decide`, { decision, note: notes[id] || undefined });
  async function contract(id: string, file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    try {
      await uploadFile(`/api/v1/admin/sponsors/${id}/contract`, file);
      list.reload();
    } catch (e) {
      setUploadError(e);
    }
  }
  return (
    <div className="stack">
      <AdminError error={list.error ?? error ?? uploadError} />
      <label>
        {t('statusFilter')}
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {SPONSOR_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`sponsorStatuses.${s}`)}
            </option>
          ))}
        </select>
      </label>
      {list.data && list.data.length === 0 && <p className="hint">{t('noSponsors')}</p>}
      <Table head={[t('sponsor'), t('contact'), t('contract'), '']}>
        {paged.rows.map((s) => (
          <tr key={s.id}>
            <td>{s.name}</td>
            <td>
              {s.contactName}
              <br />
              <span className="hint">
                {s.phone} · {s.email}
              </span>
            </td>
            <td>
              {s.contractFile?.startsWith('upload:') ? (
                <a href={`/api/v1/admin/uploads/${s.contractFile.slice(7)}`}>
                  {t('downloadContract')}
                </a>
              ) : (
                <span className="hint">{t('noContract')}</span>
              )}
              {canWrite && (
                <label className="hint" style={{ display: 'block' }}>
                  {t('uploadContract')}
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => contract(s.id, e.target.files?.[0])}
                  />
                </label>
              )}
            </td>
            <td>
              {canWrite && (
                <div className="stack">
                  <input
                    placeholder={t('notePlaceholder')}
                    value={notes[s.id] ?? ''}
                    maxLength={300}
                    onChange={(e) => setNotes({ ...notes, [s.id]: e.target.value })}
                  />
                  <div className="row">
                    {s.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => decide(s.id, 'approve')}>
                          {t('approve')}
                        </button>
                        <button
                          type="button"
                          className="link-button danger"
                          onClick={() => decide(s.id, 'reject')}
                        >
                          {t('reject')}
                        </button>
                      </>
                    )}
                    {s.status === 'approved' && (
                      <button
                        type="button"
                        className="link-button danger"
                        onClick={() => decide(s.id, 'suspend')}
                      >
                        {t('suspend')}
                      </button>
                    )}
                    {s.status === 'suspended' && (
                      <button type="button" onClick={() => decide(s.id, 'reinstate')}>
                        {t('reinstate')}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Pager {...paged.pager} />
    </div>
  );
}

function Prices({ canWrite }: { canWrite: boolean }) {
  const t = useTranslations('admin.sponsors');
  const list = useLoad<PriceRow[]>('/price-list');
  const { run, error } = useAction(list.reload);
  const [edit, setEdit] = useState<Record<string, { price: string; min: string }>>({});
  return (
    <div className="stack">
      <AdminError error={list.error ?? error} />
      <p className="hint">{t('pricesHint')}</p>
      <Table head={[t('format'), t('unit'), t('unitPrice'), t('minQuantity'), '']}>
        {(list.data ?? []).map((p) => {
          const e = edit[p.format] ?? { price: String(p.unitPriceUzs), min: String(p.minQuantity) };
          return (
            <tr key={p.format}>
              <td>{t(`formats.${p.format}`)}</td>
              <td>{t(`units.${p.unit}`)}</td>
              <td>
                <input
                  type="number"
                  min={0}
                  value={e.price}
                  disabled={!canWrite}
                  onChange={(ev) =>
                    setEdit({ ...edit, [p.format]: { ...e, price: ev.target.value } })
                  }
                />
              </td>
              <td>
                <input
                  type="number"
                  min={1}
                  value={e.min}
                  disabled={!canWrite}
                  onChange={(ev) =>
                    setEdit({ ...edit, [p.format]: { ...e, min: ev.target.value } })
                  }
                />
              </td>
              <td>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() =>
                      run('PUT', `/price-list/${p.format}`, {
                        unit: p.unit,
                        unitPriceUzs: Number(e.price),
                        minQuantity: Number(e.min),
                        active: p.active,
                      })
                    }
                  >
                    {t('save')}
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
