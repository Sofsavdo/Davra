'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { lettersApi, type PublicLetterBox } from '@/lib/letters';
import { ErrorText } from './error-text';
import { NameStep } from './name-step';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

const MAX = 500;

function linkParams(): { ref?: string; src?: string } {
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  const src = params.get('src');
  return {
    ref: ref && /^[0-9A-Za-z]{10}$/.test(ref) ? ref : undefined,
    src: src && /^[a-z_]{1,32}$/.test(src) ? src : undefined,
  };
}

/**
 * Write screen opened straight from a letter-box link (TZ 4.2, 2.2): no login before composing;
 * the name is asked only when sending. Rude text comes back as "write it differently".
 */
export function LetterWrite({ publicId }: { publicId: string }) {
  const t = useTranslations('letters');
  const { status } = useSession();
  const [box, setBox] = useState<PublicLetterBox | null>(null);
  const [missing, setMissing] = useState(false);
  const [body, setBody] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [phase, setPhase] = useState<'compose' | 'name' | 'sending' | 'sent'>('compose');
  const [error, setError] = useState<unknown>(null);
  const opened = useRef(false);

  useEffect(() => {
    if (status === 'loading') return;
    let cancelled = false;
    lettersApi.publicBox(publicId).then(
      (b) => !cancelled && setBox(b),
      () => !cancelled && setMissing(true),
    );
    return () => {
      cancelled = true;
    };
  }, [publicId, status]);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void lettersApi.shareEvent({ objectId: publicId, event: 'open', ...linkParams() });
  }, [publicId]);

  async function send() {
    setPhase('sending');
    setError(null);
    try {
      await lettersApi.write(publicId, {
        body,
        anonymous: anonymous && !box?.signedOnly,
        ...linkParams(),
      });
      setPhase('sent');
    } catch (e) {
      setError(e);
      setPhase('compose');
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (status === 'signed-in') void send();
    else setPhase('name');
  }

  if (missing) return <p className="card">{t('notFound')}</p>;
  if (!box) return <PageSkeleton />;
  if (box.isOwner) {
    return (
      <section className="card stack">
        <p>{t('ownBox')}</p>
        <Link className="button primary" href="/letters">
          {t('openInbox')}
        </Link>
      </section>
    );
  }
  if (phase === 'sent') {
    return (
      <section className="card stack" data-testid="letter-sent">
        <h1>{t('sentTitle')}</h1>
        <p className="hint">{t('sentHint')}</p>
        <p>{t('challengeLine')}</p>
        <Link className="button primary" href="/create">
          {t('createYours')}
        </Link>
      </section>
    );
  }
  if (phase === 'name') {
    const { ref, src } = linkParams();
    return (
      <NameStep
        title={t('nameTitle')}
        submitLabel={t('send')}
        refId={ref}
        src={src}
        onDone={() => void send()}
      />
    );
  }

  const reasons = error instanceof ApiError && error.code === 'LETTER_REJECTED' ? error : null;
  const forcedSigned = box.signedOnly;
  return (
    <form className="card stack" onSubmit={submit}>
      <h1>{t('writeTitle', { name: box.ownerName })}</h1>
      <textarea
        data-testid="letter-body"
        value={body}
        maxLength={MAX}
        rows={6}
        required
        placeholder={t('placeholder')}
        onChange={(e) => setBody(e.target.value)}
      />
      <p className="hint">{`${body.length} / ${MAX}`}</p>
      {forcedSigned ? (
        <p className="hint">{t('signedOnlyNotice')}</p>
      ) : (
        <label className="row">
          <input
            type="checkbox"
            checked={anonymous}
            onChange={(e) => setAnonymous(e.target.checked)}
          />
          <span>{t('anonymous')}</span>
        </label>
      )}
      {box.telegramOnly && <p className="hint">{t('telegramOnlyNotice')}</p>}
      <button
        type="submit"
        className="primary"
        disabled={phase === 'sending' || body.trim() === ''}
        data-testid="letter-send"
      >
        {t('send')}
      </button>
      {reasons ? (
        <p role="alert" className="error" data-testid="letter-rejected">
          {t('rejected')}
        </p>
      ) : (
        <ErrorText error={error} />
      )}
    </form>
  );
}
