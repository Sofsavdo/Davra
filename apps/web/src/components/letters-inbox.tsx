'use client';

import { Lock, Mail, MailOpen } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { quizWebLink } from '@/lib/biz';
import { type Inbox, type LetterBox, lettersApi, type UnlockRule } from '@/lib/letters';
import { ErrorText } from './error-text';
import { ReportMenu } from './report-menu';
import { useSession } from './session-provider';

const RULES: UnlockRule[] = ['weekly', 'date', 'friends', 'birthday'];

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Letter box owner screen (TZ 4.2): unlock rule, who may write, the inbox with locked words. */
export function LettersInbox() {
  const t = useTranslations('letters');
  const locale = useLocale();
  const { status, me } = useSession();
  const [box, setBox] = useState<LetterBox | null>(null);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [rule, setRule] = useState<UnlockRule>('weekly');
  const [unlockAt, setUnlockAt] = useState('');
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);
  const [signedOnly, setSignedOnly] = useState(false);
  const [telegramOnly, setTelegramOnly] = useState(false);
  const [copied, setCopied] = useState(false);

  const apply = useCallback(([b, i]: [LetterBox, Inbox]) => {
    setBox(b);
    setInbox(i);
    setRule(b.unlockRule);
    setUnlockAt(toLocalInput(b.unlockAt));
    setMonth(b.birthdayMonth ?? 1);
    setDay(b.birthdayDay ?? 1);
    setSignedOnly(b.signedOnly);
    setTelegramOnly(b.telegramOnly);
  }, []);

  const load = useCallback(
    () => Promise.all([lettersApi.mine(), lettersApi.inbox()]).then(apply, setError),
    [apply],
  );

  useEffect(() => {
    if (status !== 'signed-in') return;
    let cancelled = false;
    Promise.all([lettersApi.mine(), lettersApi.inbox()]).then(
      (data) => !cancelled && apply(data),
      (e) => !cancelled && setError(e),
    );
    return () => {
      cancelled = true;
    };
  }, [status, apply]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    try {
      await lettersApi.update({
        unlockRule: rule,
        ...(rule === 'date' && unlockAt ? { unlockAt: new Date(unlockAt).toISOString() } : {}),
        ...(rule === 'birthday' ? { birthdayMonth: month, birthdayDay: day } : {}),
        signedOnly,
        telegramOnly,
      });
      setSaved(true);
      await load();
    } catch (e) {
      setError(e);
    }
  }

  async function copyLink() {
    if (!box) return;
    const link = quizWebLink(window.location.origin, box.publicId, me?.publicId, 'other').replace(
      '/q/',
      '/l/',
    );
    await navigator.clipboard?.writeText(link).catch(() => undefined);
    void lettersApi.shareEvent({ objectId: box.publicId, event: 'share', ref: me?.publicId });
    setCopied(true);
  }

  if (status === 'loading') return <p aria-busy="true">{t('loading')}</p>;
  if (status !== 'signed-in') {
    return (
      <section className="card stack">
        <p>{t('needProfile')}</p>
        <Link className="button primary" href="/start">
          {t('createProfile')}
        </Link>
      </section>
    );
  }

  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div className="stack" data-testid="letters-inbox">
      <section className="envelope-hero" data-testid="letters-hero">
        <span className="envelope" aria-hidden="true">
          <Mail size={44} />
        </span>
        <h1>{t('inboxTitle')}</h1>
        {inbox && (
          <p>
            {t('heroCount', {
              open: inbox.letters.filter((l) => l.state === 'open').length,
              locked: inbox.letters.filter((l) => l.state !== 'open').length,
            })}
          </p>
        )}
      </section>
      <p className="tip-card">
        <strong>{t('tipTitle')}</strong> {t('tip')}
      </p>
      {box && (
        <button type="button" className="primary" onClick={() => void copyLink()}>
          {copied ? t('linkCopied') : t('copyLink')}
        </button>
      )}
      {box?.filteredMode && <p className="hint">{t('filteredMode')}</p>}

      <section className="stack">
        {inbox?.letters.length === 0 && (
          <div className="empty-state" data-testid="letters-empty">
            <MailOpen size={36} aria-hidden="true" />
            <strong>{t('emptyTitle')}</strong>
            <p className="hint">{t('empty')}</p>
          </div>
        )}
        {inbox?.letters.map((letter) => (
          <article
            key={letter.id}
            className={`card stack letter-card ${letter.state === 'open' ? 'open' : 'locked'}`}
            data-testid="letter"
          >
            <span className="letter-icon" aria-hidden="true">
              {letter.state === 'open' ? (
                <MailOpen size={28} />
              ) : (
                <>
                  <Mail size={28} />
                  <Lock size={14} className="lock" />
                </>
              )}
            </span>
            {letter.state === 'open' ? (
              <>
                <p data-testid="letter-text">{letter.body}</p>
                <p className="hint">
                  {letter.anonymous
                    ? t('fromAnonymous')
                    : t('fromName', { name: letter.authorName ?? '' })}
                </p>
              </>
            ) : (
              <>
                <p className="words" data-testid="letter-words">
                  {letter.words?.map((w) => w ?? '▒▒▒').join(' ')}
                </p>
                <p className="hint">
                  {letter.opensAt
                    ? t('opensAt', { date: fmt.format(new Date(letter.opensAt)) })
                    : inbox.unlockRule === 'friends'
                      ? t('friendsProgress', {
                          done: inbox.friendsPlayed,
                          needed: inbox.friendsNeeded,
                        })
                      : t('locked')}
                </p>
              </>
            )}
            <ReportMenu
              onReport={(reason) => lettersApi.report(letter.id, reason)}
              onBlock={async () => {
                await lettersApi.blockAuthor(letter.id);
                await load();
              }}
            />
            <button
              type="button"
              className="link"
              onClick={() => void lettersApi.remove(letter.id).then(load)}
            >
              {t('remove')}
            </button>
          </article>
        ))}
      </section>

      <form className="card stack" onSubmit={save}>
        <h2>{t('settings')}</h2>
        <fieldset className="stack">
          <legend>{t('ruleTitle')}</legend>
          {RULES.map((r) => (
            <label key={r} className="row">
              <input type="radio" name="rule" checked={rule === r} onChange={() => setRule(r)} />
              <span>{t(`rules.${r}`)}</span>
            </label>
          ))}
        </fieldset>
        {rule === 'date' && (
          <input
            type="datetime-local"
            required
            value={unlockAt}
            onChange={(e) => setUnlockAt(e.target.value)}
          />
        )}
        {rule === 'birthday' && (
          <div className="row">
            <input
              type="number"
              min={1}
              max={12}
              value={month}
              aria-label={t('month')}
              onChange={(e) => setMonth(Number(e.target.value))}
            />
            <input
              type="number"
              min={1}
              max={31}
              value={day}
              aria-label={t('day')}
              onChange={(e) => setDay(Number(e.target.value))}
            />
          </div>
        )}
        <label className="row">
          <input
            type="checkbox"
            checked={signedOnly}
            onChange={(e) => setSignedOnly(e.target.checked)}
          />
          <span>{t('signedOnly')}</span>
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={telegramOnly}
            onChange={(e) => setTelegramOnly(e.target.checked)}
          />
          <span>{t('telegramOnly')}</span>
        </label>
        <button type="submit" className="primary">
          {t('save')}
        </button>
        {saved && <p className="hint">{t('saved')}</p>}
      </form>
      <ErrorText error={error} />
    </div>
  );
}
