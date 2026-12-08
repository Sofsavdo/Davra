'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { cabinetApi, can, uploadFile } from '@/lib/admin';
import { useAdmin } from './admin-context';
import { AdminError } from './admin-error';
import { Table, useAction, useLoad } from './admin-hooks';

interface Me {
  name: string;
  status: string;
  contractUntil: string | null;
  paymentTerms: string | null;
}
interface SummaryRow {
  status: string;
  campaigns: number;
  priceUzs: number;
}
interface CampaignRow {
  id: string;
  format: string;
  name: string;
  status: string;
  quantity: number;
  priceUzs: number;
  startsAt: string;
  endsAt: string;
  reviewNote: string | null;
  paidAt: string | null;
}
interface PriceRow {
  format: string;
  unit: string;
  unitPriceUzs: number;
  minQuantity: number;
}

const money = (n: number) => `${n.toLocaleString('ru-RU')} UZS`;

/** Dashboard of aggregates only: a sponsor never sees personal data (TZ 5.5). */
export function SponsorOverview() {
  const t = useTranslations('admin.sponsor');
  const me = useLoad<Me>('/me', 'cabinet');
  const summary = useLoad<SummaryRow[]>('/summary', 'cabinet');
  return (
    <div className="stack">
      <AdminError error={me.error ?? summary.error} />
      {me.data && (
        <section className="card stack">
          <h3>{me.data.name}</h3>
          <p>
            {t('accountStatus')}: {t(`accountStatuses.${me.data.status}`)}
          </p>
          {me.data.contractUntil && (
            <p>
              {t('contractUntil')}: {new Date(me.data.contractUntil).toLocaleDateString()}
            </p>
          )}
        </section>
      )}
      <SponsorKpis />
      <Table head={[t('status'), t('campaigns'), t('amount')]}>
        {(summary.data ?? []).map((row) => (
          <tr key={row.status}>
            <td>{t(`statuses.${row.status}`)}</td>
            <td>{row.campaigns}</td>
            <td>{money(row.priceUzs)}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

/** Spec 5: impressions, clicks, CTR and subscribers summed over the sponsor's own campaigns. */
function SponsorKpis() {
  const t = useTranslations('admin.sponsor');
  const { data } = useLoad<CampaignRow[]>('/campaigns', 'cabinet');
  const [totals, setTotals] = useState<{
    impressions: number;
    clicks: number;
    subscribers: number;
  } | null>(null);
  useEffect(() => {
    if (!data) return;
    let alive = true;
    Promise.all(
      data
        .filter((c) => c.format === 'ad_slot' || c.format === 'channel_gate')
        .map((c) =>
          cabinetApi<Partial<AdReport & GateReport>>(
            'GET',
            c.format === 'ad_slot'
              ? `/campaigns/${c.id}/ad-report`
              : `/campaigns/${c.id}/gate-report`,
          ).catch(() => ({}) as Partial<AdReport & GateReport>),
        ),
    ).then((reports) => {
      if (!alive) return;
      setTotals({
        impressions: reports.reduce((n, r) => n + (r.impressions ?? 0), 0),
        clicks: reports.reduce((n, r) => n + (r.clicks ?? 0), 0),
        subscribers: reports.reduce((n, r) => n + (r.netSubscribers ?? 0), 0),
      });
    });
    return () => {
      alive = false;
    };
  }, [data]);
  if (!totals) return null;
  const ctr = totals.impressions === 0 ? 0 : totals.clicks / totals.impressions;
  const num = (n: number) => n.toLocaleString('ru-RU');
  return (
    <div className="kpi-grid" data-testid="sponsor-kpis">
      <div className="kpi">
        <span className="kpi-label">{t('reportKeys.impressions')}</span>
        <strong className="kpi-value">{num(totals.impressions)}</strong>
      </div>
      <div className="kpi">
        <span className="kpi-label">{t('reportKeys.clicks')}</span>
        <strong className="kpi-value">{num(totals.clicks)}</strong>
      </div>
      <div className="kpi">
        <span className="kpi-label">{t('reportKeys.ctr')}</span>
        <strong className="kpi-value">{Math.round(ctr * 1000) / 10}%</strong>
      </div>
      <div className="kpi">
        <span className="kpi-label">{t('reportKeys.netSubscribers')}</span>
        <strong className="kpi-value">{num(totals.subscribers)}</strong>
      </div>
    </div>
  );
}

interface AdReport {
  impressions: number;
  clicks: number;
  ctr: number;
}
interface GateReport {
  passed: number;
  verified: number;
  after24h: number;
  after7d: number;
  netSubscribers: number;
}

function Report({ campaign }: { campaign: CampaignRow }) {
  const t = useTranslations('admin.sponsor');
  const path =
    campaign.format === 'channel_gate'
      ? `/campaigns/${campaign.id}/gate-report`
      : campaign.format === 'ad_slot'
        ? `/campaigns/${campaign.id}/ad-report`
        : null;
  const { data, error } = useLoad<AdReport & GateReport>(path, 'cabinet');
  if (!path) return <p className="hint">{t('noReport')}</p>;
  return (
    <section className="card stack" aria-label={t('report')}>
      <AdminError error={error} />
      {data && (
        <dl className="admin-kv kpi-grid">
          {Object.entries(data)
            .filter(([, v]) => typeof v === 'number')
            .map(([key, value]) => (
              <div key={key}>
                <dt>{t(`reportKeys.${key}`)}</dt>
                <dd>{String(value)}</dd>
              </div>
            ))}
        </dl>
      )}
    </section>
  );
}

export function SponsorOrders() {
  const t = useTranslations('admin.sponsor');
  const { me } = useAdmin();
  const { data, error, reload } = useLoad<CampaignRow[]>('/campaigns', 'cabinet');
  const { run, error: actionError } = useAction(reload, 'cabinet');
  const [open, setOpen] = useState<string | null>(null);
  const canOrder = can(me, 'cabinet.orders');
  return (
    <div className="stack">
      <AdminError error={error ?? actionError} />
      <Table
        head={[t('name'), t('format'), t('status'), t('quantity'), t('price'), t('period'), '']}
      >
        {(data ?? []).map((c) => (
          <tr key={c.id}>
            <td>
              <button className="link-button" onClick={() => setOpen(open === c.id ? null : c.id)}>
                {c.name}
              </button>
              {c.reviewNote && <div className="hint">{c.reviewNote}</div>}
            </td>
            <td>{t(`formats.${c.format}`)}</td>
            <td>{t(`statuses.${c.status}`)}</td>
            <td>{c.quantity.toLocaleString('ru-RU')}</td>
            <td>{money(c.priceUzs)}</td>
            <td>
              {new Date(c.startsAt).toLocaleDateString()} –{' '}
              {new Date(c.endsAt).toLocaleDateString()}
            </td>
            <td>
              {canOrder && (c.status === 'draft' || c.status === 'returned') && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/campaigns/${c.id}/submit`)}
                >
                  {t('submit')}
                </button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      {open && data?.find((c) => c.id === open) && (
        <Report campaign={data.find((c) => c.id === open)!} />
      )}
    </div>
  );
}

const ORDER_LANGS = ['uz', 'ru', 'en'] as const;
const dayInput = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

/** New order with an automatic price from the price list (TZ 5.3 steps 4–5). */
export function SponsorNewOrder() {
  const t = useTranslations('admin.sponsor');
  const prices = useLoad<PriceRow[]>('/price-list', 'cabinet');
  const [format, setFormat] = useState('');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [startsAt, setStartsAt] = useState(dayInput(3));
  const [endsAt, setEndsAt] = useState(dayInput(10));
  const [langs, setLangs] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [channel, setChannel] = useState('');
  const [quote, setQuote] = useState<{ priceUzs: number } | null>(null);
  const [quoteError, setQuoteError] = useState<unknown>(null);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState(false);

  const price = prices.data?.find((p) => p.format === format);
  const qty = Number(quantity);

  useEffect(() => {
    // The price is recomputed on the server for every change, so the sponsor sees what they will pay.
    if (!format || !Number.isInteger(qty) || qty < 1) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setQuote(null);
      return;
    }
    let cancelled = false;
    const query = new URLSearchParams({
      format,
      quantity: String(qty),
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
    });
    cabinetApi<{ priceUzs: number }>('GET', `/quote?${query}`).then(
      (q) => {
        if (!cancelled) {
          setQuote(q);
          setQuoteError(null);
        }
      },
      (e) => {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(e);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [format, qty, startsAt, endsAt]);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const res = await uploadFile<{ url: string }>('/api/v1/cabinet/uploads/creative', file);
      setImageUrl(res.url);
    } catch (e) {
      setError(e);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCreated(false);
    try {
      await cabinetApi('POST', '/campaigns', {
        format,
        name,
        quantity: qty,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        audience: langs.length ? { langs } : {},
        creative: {
          title,
          text,
          ...(linkUrl ? { linkUrl } : {}),
          ...(imageUrl ? { imageUrl } : {}),
          ...(instagramUrl ? { instagramUrl } : {}),
          ...(format === 'channel_gate' && channel ? { channel } : {}),
        },
      });
      setCreated(true);
      setName('');
      setTitle('');
      setText('');
      setImageUrl('');
    } catch (e) {
      setError(e);
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <AdminError error={prices.error} />
      <label>
        {t('format')}
        <select value={format} onChange={(e) => setFormat(e.target.value)} required>
          <option value="">—</option>
          {(prices.data ?? []).map((p) => (
            <option key={p.format} value={p.format}>
              {t(`formats.${p.format}`)}
            </option>
          ))}
        </select>
      </label>
      {price && (
        <p className="hint">
          {t('priceHint', {
            price: money(price.unitPriceUzs),
            unit: t(`units.${price.unit}`),
            min: price.minQuantity.toLocaleString('ru-RU'),
          })}
        </p>
      )}
      <label>
        {t('name')}
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={3}
          maxLength={120}
        />
      </label>
      <label>
        {t('quantity')}
        <input
          inputMode="numeric"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))}
          required
        />
      </label>
      <label>
        {t('from')}
        <input
          type="date"
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
          required
        />
      </label>
      <label>
        {t('to')}
        <input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} required />
      </label>
      <fieldset>
        <legend>{t('audienceLangs')}</legend>
        {ORDER_LANGS.map((lang) => (
          <label key={lang}>
            <input
              type="checkbox"
              checked={langs.includes(lang)}
              onChange={(e) =>
                setLangs(e.target.checked ? [...langs, lang] : langs.filter((l) => l !== lang))
              }
            />{' '}
            {lang.toUpperCase()}
          </label>
        ))}
      </fieldset>
      <label>
        {t('creativeTitle')}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          minLength={3}
          maxLength={80}
        />
      </label>
      <label>
        {t('creativeText')}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
          minLength={3}
          maxLength={400}
          rows={3}
        />
      </label>
      <label>
        {t('instagramUrl')}
        <input
          type="url"
          value={instagramUrl}
          placeholder="https://www.instagram.com/..."
          maxLength={200}
          onChange={(e) => setInstagramUrl(e.target.value)}
        />
        <span className="hint">{t('instagramHint')}</span>
      </label>
      <label>
        {t('creativeImage')}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => pickImage(e.target.files?.[0])}
        />
        {imageUrl && (
          <img src={imageUrl} alt="" style={{ display: 'block', maxWidth: 160, marginTop: 6 }} />
        )}
      </label>
      <label>
        {t('linkUrl')}
        <input
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
          placeholder="https://"
        />
      </label>
      {format === 'channel_gate' && (
        <label>
          {t('channel')}
          <input
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            placeholder="@channel"
          />
        </label>
      )}
      {quote && (
        <p role="status" data-testid="quote">
          {t('total', { price: money(quote.priceUzs) })}
        </p>
      )}
      <AdminError error={quoteError ?? error} />
      {created && <p role="status">{t('created')}</p>}
      <button type="submit">{t('create')}</button>
    </form>
  );
}

interface OwnInvoice {
  id: string;
  number: string;
  campaignName: string;
  amountUzs: number;
  paidUzs: number;
  balanceUzs: number;
  status: string;
  overdue: boolean;
  dueAt: string;
}

/** The sponsor's own invoices and what is still owed (TZ 8.3). */
export function SponsorInvoices() {
  const t = useTranslations('admin.sponsor');
  const { data, error } = useLoad<{ items: OwnInvoice[] }>('/invoices', 'cabinet');
  return (
    <div className="stack">
      <AdminError error={error} />
      <Table
        head={[
          t('invoiceNumber'),
          t('name'),
          t('amount'),
          t('paid'),
          t('balance'),
          t('dueAt'),
          t('status'),
        ]}
      >
        {(data?.items ?? []).map((i) => (
          <tr key={i.id}>
            <td>{i.number}</td>
            <td>{i.campaignName}</td>
            <td>{money(i.amountUzs)}</td>
            <td>{money(i.paidUzs)}</td>
            <td>{money(i.balanceUzs)}</td>
            <td>{new Date(i.dueAt).toLocaleDateString()}</td>
            <td>{i.overdue ? t('overdue') : t(`invoiceStatuses.${i.status}`)}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

interface OwnPrize {
  id: string;
  name: string;
  active: boolean;
  total: number;
  remaining: number;
  assigned: number;
  delivered: number;
  redeemed: number;
  expired: number;
  outOfStock: boolean;
}

/** The sponsor's prizes: stock and use counts only, never codes or people (TZ 5.5, 6.7). */
export function SponsorPrizes() {
  const t = useTranslations('admin.sponsor');
  const { data, error } = useLoad<{ items: OwnPrize[] }>('/prizes', 'cabinet');
  return (
    <div className="stack">
      <AdminError error={error} />
      <Table
        head={[
          t('prizeName'),
          t('prizeStock'),
          t('prizeAssigned'),
          t('prizeClaimed'),
          t('prizeRedeemed'),
          t('prizeExpired'),
          t('status'),
        ]}
      >
        {(data?.items ?? []).map((p) => (
          <tr key={p.id}>
            <td>{p.name}</td>
            <td>
              {p.remaining} / {p.total}
            </td>
            <td>{p.assigned}</td>
            <td>{p.delivered}</td>
            <td>{p.redeemed}</td>
            <td>{p.expired}</td>
            <td>
              {p.outOfStock ? t('outOfStock') : p.active ? t('prizeActive') : t('prizeInactive')}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
