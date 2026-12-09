'use client';

import { Lock } from 'lucide-react';
import { pickName } from '@/lib/names';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { bizApi } from '@/lib/biz';
import { ALL_CARD_THUMBS, cardThumb } from '@/lib/card-art';
import { useImagesReady } from '@/lib/images-ready';
import { fetchQuery, setQueryData, useQuery } from '@/lib/query';
import { cardsApi, type CardTemplate, type PublicCard } from '@/lib/cards';
import { botLink, shortWebLink, telegramShareUrl } from '@/lib/share-link';
import { currentTelegramWebApp } from '@/lib/telegram';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

const NAME_MAX = 40;
const WISH_MAX = 150;
const INSTAGRAM_STORY_URL = 'https://www.instagram.com/create/story/';

/** The card constructor (TZ 4.3): pick a free or earned template, fill it in, share it. */
export function CardMaker() {
  const t = useTranslations('cardMaker');
  const locale = useLocale();
  const params = useSearchParams();
  const { status, me, isMiniApp } = useSession();
  const sessionId = params.get('session') ?? undefined;
  const [kind, setKind] = useState<'greeting' | 'result'>(
    params.get('kind') === 'result' && sessionId ? 'result' : 'greeting',
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [wish, setWish] = useState('');
  const [made, setMade] = useState<PublicCard | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Both tabs' templates live in the shared cache and every thumbnail is loaded before the grid is
  // drawn, so the screen appears once, complete, and switching tabs is instant.
  const signedIn = status === 'signed-in';
  const templatesKey = (k: 'greeting' | 'result') => `cards.templates.${k}`;
  const loadTemplates = (k: 'greeting' | 'result') => cardsApi.templates(k);
  const { data: templatesData, error: loadError } = useQuery<CardTemplate[]>(
    signedIn ? templatesKey(kind) : null,
    () => loadTemplates(kind),
    { persist: false },
  );
  const templates = templatesData ?? null;
  const thumbsReady = useImagesReady(signedIn ? ALL_CARD_THUMBS : null);
  const refreshTemplates = async () =>
    setQueryData(templatesKey(kind), await loadTemplates(kind), false);

  useEffect(() => {
    if (!signedIn) return;
    const other = kind === 'greeting' ? 'result' : 'greeting';
    void fetchQuery(templatesKey(other), () => loadTemplates(other), false).catch(() => undefined);
  }, [signedIn, kind]);

  // The first open template is picked until the person chooses one.
  const picked = chosen ?? templates?.find((x) => x.state === 'open')?.code ?? null;

  if (status === 'loading' || (signedIn && !loadError && (!templates || !thumbsReady)))
    return <PageSkeleton row tiles={1} />;
  if (status !== 'signed-in') {
    return (
      <div className="stack">
        <h1>{t('title')}</h1>
        <p>{t('needName')}</p>
        <Link className="button primary" href="/start">
          {t('signIn')}
        </Link>
      </div>
    );
  }

  const pick = (tpl: CardTemplate) => {
    if (tpl.state === 'open') setChosen(tpl.code);
  };

  const visit = async (tpl: CardTemplate) => {
    try {
      const { url } = await cardsApi.visit(tpl.code);
      const webApp = currentTelegramWebApp();
      if (isMiniApp && webApp) webApp.openLink(url);
      else window.open(url, '_blank', 'noopener');
      await refreshTemplates();
    } catch (e) {
      setError(e);
    }
  };

  const create = async () => {
    if (!picked) return;
    setError(null);
    try {
      setMade(
        await cardsApi.create(
          kind === 'greeting'
            ? { templateCode: picked, name, wish }
            : { templateCode: picked, sessionId },
        ),
      );
    } catch (e) {
      setError(e);
      await refreshTemplates().catch(() => undefined);
    }
  };

  if (made) {
    const ref = me?.publicId;
    const link = (src: 'telegram' | 'other') => botLink('card', made.publicId, ref, src);
    const storyUrl = () =>
      new URL(`/card/card/${made.publicId}/story`, window.location.origin).toString();
    const event = (name: string, src: string) =>
      void bizApi.shareEvent({
        objectType: 'card',
        objectId: made.publicId,
        event: name,
        ref,
        src,
      });

    const shareStory = async () => {
      event('story_click', 'instagram');
      try {
        await navigator.clipboard.writeText(shortWebLink('card', made.publicId, ref, 'instagram'));
      } catch {
        // the picture is still handed over below
      }
      setNotice(t('storyGuide'));
      try {
        const webApp = currentTelegramWebApp();
        if (isMiniApp && webApp) {
          webApp.downloadFile?.({ url: storyUrl(), file_name: `davra-card-${made.publicId}.png` });
          await new Promise((r) => setTimeout(r, 3000));
          webApp.openLink(INSTAGRAM_STORY_URL);
          return;
        }
        const blob = await (await fetch(storyUrl())).blob();
        const file = new File([blob], `davra-card-${made.publicId}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] });
          return;
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(a.href);
      } catch {
        // cancelled by the user; the link is copied anyway
      }
    };

    const shareElsewhere = async () => {
      const webApp = currentTelegramWebApp();
      const inTelegram = Boolean(isMiniApp && webApp);
      event('share_click', inTelegram ? 'telegram' : 'other');
      const url = link(inTelegram ? 'telegram' : 'other');
      if (inTelegram && webApp) {
        webApp.openTelegramLink(telegramShareUrl(url, t('inviteText')));
        return;
      }
      if (navigator.share) {
        try {
          await navigator.share({ url, text: t('inviteText') });
          return;
        } catch {
          // fall through to copying
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        setNotice(t('copied'));
      } catch {
        setNotice(url);
      }
    };

    return (
      <section className="card stack" data-testid="card-made" data-public-id={made.publicId}>
        <h1>{t('ready')}</h1>
        <img
          src={`/card/card/${made.publicId}/frame`}
          alt={t('ready')}
          width={900}
          height={1350}
          style={{
            width: '100%',
            maxWidth: 360,
            height: 'auto',
            alignSelf: 'center',
            borderRadius: 20,
          }}
        />
        <button type="button" className="button primary" onClick={() => void shareStory()}>
          {t('shareStory')}
        </button>
        <button type="button" className="button secondary" onClick={() => void shareElsewhere()}>
          {t('shareElsewhere')}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            setMade(null);
            setName('');
            setWish('');
          }}
        >
          {t('another')}
        </button>
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
      </section>
    );
  }

  const ready =
    picked !== null &&
    (kind === 'result' ? Boolean(sessionId) : name.trim().length > 0 && wish.trim().length > 0);

  return (
    <section className="stack" data-testid="card-maker">
      <h1>{t('title')}</h1>
      <p className="hint">{t('intro')}</p>
      <ErrorText error={error ?? loadError} />

      <div role="tablist" className="segmented">
        {(['greeting', 'result'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            data-testid={`card-kind-${k}`}
            className={kind === k ? 'on' : undefined}
            onClick={() => {
              setKind(k);
              setChosen(null);
            }}
          >
            {t(`kinds.${k}`)}
          </button>
        ))}
      </div>

      {kind === 'result' && !sessionId && <p>{t('needResult')}</p>}

      <ul className="tpl-grid" data-testid="card-templates">
        {templates?.map((tpl) => (
          <li
            key={tpl.code}
            data-testid={`tpl-${tpl.code}`}
            data-state={tpl.state}
            aria-current={picked === tpl.code ? 'true' : undefined}
            className="tpl"
            data-kind={kind}
            style={{
              ['--tpl-from' as string]: tpl.style.from,
              ['--tpl-to' as string]: tpl.style.to,
            }}
          >
            <button
              type="button"
              className="tpl-pick"
              disabled={tpl.state === 'locked'}
              onClick={() => pick(tpl)}
            >
              <img src={cardThumb(tpl.code, kind)} alt="" width={240} height={360} loading="lazy" />
              {tpl.state === 'locked' && (
                <span className="tpl-lock" aria-hidden="true">
                  <Lock size={18} />
                </span>
              )}
              <span className="tpl-name">{pickName(tpl.names, locale)}</span>
            </button>
            {tpl.requirement && (
              <span className="hint" data-testid={`tpl-hint-${tpl.code}`}>
                {' '}
                <Lock size={12} aria-hidden="true" />{' '}
                {t(`unlock.${tpl.requirement.type}`, {
                  have: tpl.requirement.have,
                  need: tpl.requirement.need,
                })}
                {tpl.requirement.type === 'sponsor_visit' && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => void visit(tpl)}
                  >
                    {t('openSponsor')}
                  </button>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>

      {kind === 'greeting' && (
        <>
          <label className="stack">
            <span>{t('name')}</span>
            <input
              value={name}
              maxLength={NAME_MAX}
              placeholder={t('namePlaceholder')}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="stack">
            <span>{t('wish')}</span>
            <textarea
              value={wish}
              maxLength={WISH_MAX}
              placeholder={t('wishPlaceholder')}
              onChange={(e) => setWish(e.target.value)}
            />
          </label>
        </>
      )}

      <button
        type="button"
        className="button primary"
        data-testid="card-create"
        disabled={!ready}
        onClick={() => void create()}
      >
        {t('create')}
      </button>
    </section>
  );
}
