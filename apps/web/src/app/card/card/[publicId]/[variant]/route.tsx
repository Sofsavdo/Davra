import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';
import { CARD_SIZES, type CardVariant, artName, loadArt, loadFont, cachedPng } from '@/lib/og';
import { fetchPublicCard } from '@/lib/server-api';

// Greeting, result and recap cards (TZ 4.3): the same Satori renderer as the quiz cards (TZ 2.2).
// Each template has its own framed art (assets/cards/<code>.jpg); the text sits in its open top half.

const SHADOW = '0 4px 18px rgba(10, 4, 40, 0.8)';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ publicId: string; variant: string }> },
) {
  const { publicId, variant } = await params;
  if (!(variant in CARD_SIZES)) return new Response('Not found', { status: 404 });
  const card = await fetchPublicCard(publicId);
  if (!card) return new Response('Not found', { status: 404 });

  const t = await getTranslations({ locale: card.lang, namespace: 'cardMaker' });
  const story = variant === 'story';
  const { from, to } = card.style;
  const stats = card.kind === 'recap' ? card.stats : null;
  const headline =
    card.kind === 'greeting'
      ? card.name
      : card.kind === 'recap'
        ? (stats?.season ?? t('recapAlt'))
        : t(`games.${card.game ?? 'blitz'}`);
  const body =
    card.kind === 'greeting'
      ? card.wish
      : card.kind === 'recap'
        ? t('recapLine', { friends: stats?.friends ?? 0, xp: stats?.xp ?? 0 })
        : t('resultScore', { score: card.score ?? 0 });
  const author = card.kind !== 'greeting' ? card.authorName : null;
  const art = await loadArt(artName(card.templateCode, card.kind));
  const backdrop = `linear-gradient(165deg, ${from} 0%, #120a2e 55%, ${to} 100%)`;

  const brand = (size: number) => (
    <div
      style={{
        display: 'flex',
        padding: `${size * 0.3}px ${size * 0.8}px`,
        borderRadius: 999,
        background: 'rgba(255,255,255,0.14)',
        border: '2px solid rgba(255,255,255,0.35)',
        fontSize: size,
        letterSpacing: 2,
      }}
    >
      DAVRA
    </div>
  );

  // Text block that sits on the art; a soft plate keeps it legible on light templates.
  const text = (scale: number, maxWidth: number) => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 22 * scale,
        padding: `${30 * scale}px ${40 * scale}px`,
        borderRadius: 40 * scale,
        background: 'rgba(14, 8, 40, 0.38)',
        maxWidth,
        textAlign: 'center',
      }}
    >
      <div style={{ display: 'flex', fontSize: 86 * scale, lineHeight: 1.08, textShadow: SHADOW }}>
        {headline}
      </div>
      <div
        style={{
          display: 'flex',
          fontSize: 44 * scale,
          lineHeight: 1.25,
          color: card.kind === 'greeting' ? '#ffffff' : '#ffd27a',
          textShadow: SHADOW,
        }}
      >
        {body}
      </div>
      {author && (
        <div style={{ display: 'flex', fontSize: 36 * scale, opacity: 0.9, textShadow: SHADOW }}>
          {author}
        </div>
      )}
    </div>
  );

  const image = story ? (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: backdrop,
        color: '#ffffff',
        fontFamily: 'Inter',
        position: 'relative',
      }}
    >
      <div style={{ display: 'flex', marginTop: 70 }}>{brand(40)}</div>
      <div
        style={{
          display: 'flex',
          position: 'relative',
          marginTop: 40,
          width: 900,
          height: 1350,
          borderRadius: 36,
          overflow: 'hidden',
          boxShadow: '0 30px 80px rgba(0,0,0,0.55)',
          justifyContent: 'center',
        }}
      >
        <img
          alt=""
          src={art}
          width={900}
          height={1350}
          style={{ position: 'absolute', top: 0, left: 0 }}
        />
        <div style={{ display: 'flex', marginTop: 190 }}>{text(1, 720)}</div>
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 50,
          width: 760,
          height: 200,
          borderRadius: 50,
          border: '7px dashed rgba(255,255,255,0.9)',
          background: 'rgba(255,255,255,0.1)',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 54,
        }}
      >
        {t('linkHere')}
      </div>
    </div>
  ) : (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        background: backdrop,
        color: '#ffffff',
        fontFamily: 'Inter',
      }}
    >
      <div style={{ display: 'flex', width: 420, height: 630, position: 'relative' }}>
        <img alt="" src={art} width={420} height={630} />
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'flex-start',
          gap: 22,
          padding: '0 60px',
          width: 780,
        }}
      >
        {brand(26)}
        <div style={{ display: 'flex', fontSize: 64, lineHeight: 1.08, textShadow: SHADOW }}>
          {headline}
        </div>
        <div style={{ display: 'flex', fontSize: 34, color: '#ffd27a', lineHeight: 1.25 }}>
          {body}
        </div>
        {author && <div style={{ display: 'flex', fontSize: 28, opacity: 0.85 }}>{author}</div>}
        <div
          style={{
            display: 'flex',
            marginTop: 10,
            padding: '12px 28px',
            borderRadius: 999,
            background: 'linear-gradient(90deg, #8f7bff, #ff6b8b)',
            fontSize: 28,
          }}
        >
          {t('cta')}
        </div>
      </div>
    </div>
  );

  const font = await loadFont();
  return cachedPng(
    `card:${variant}:${JSON.stringify(card)}`,
    () =>
      new ImageResponse(image, {
        ...CARD_SIZES[variant as CardVariant],
        fonts: [{ name: 'Inter', data: font, weight: 700, style: 'normal' }],
      }),
  );
}
