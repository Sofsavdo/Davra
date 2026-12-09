import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';
import { CardFooter, footerText } from '@/lib/card-footer';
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
  // `frame`: the card alone (900×1350), text inside the template's frame; shown in the app.
  const frame = variant === 'frame';
  if (!(variant in CARD_SIZES) && !frame) return new Response('Not found', { status: 404 });
  const card = await fetchPublicCard(publicId);
  if (!card) return new Response('Not found', { status: 404 });

  const t = await getTranslations({ locale: card.lang, namespace: 'cardMaker' });
  const foot = await footerText(card.lang);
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
        : card.game === 'iq'
          ? t('resultIq', { score: card.score ?? 0 })
          : t('resultScore', { score: card.score ?? 0 });
  const author = card.kind !== 'greeting' ? card.authorName : null;
  // The IQ result is a certificate: kicker, name, a big number in gold, a title and the scale line.
  const iq = card.kind === 'result' && card.game === 'iq' ? (card.score ?? 0) : null;
  const iqBand = iq === null ? 0 : iq < 70 ? 0 : iq < 85 ? 1 : iq < 115 ? 2 : iq < 130 ? 3 : 4;
  const art = await loadArt(artName(card.templateCode, card.kind));
  // Greeting text in the middle of the frame; a result stays above the trophy in the art.
  const textTop = card.kind === 'greeting' ? 420 : 190;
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
      <div
        style={{
          display: 'flex',
          fontSize: (iq === null ? 86 : 44) * scale,
          lineHeight: 1.08,
          textShadow: SHADOW,
          letterSpacing: iq === null ? 0 : 6,
        }}
      >
        {iq === null ? headline : t('iqKicker')}
      </div>
      {iq !== null && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <div style={{ display: 'flex', fontSize: 40 * scale, opacity: 0.9, textShadow: SHADOW }}>
            {author}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 230 * scale,
              lineHeight: 1,
              fontWeight: 900,
              color: '#ffd27a',
              textShadow: SHADOW,
            }}
          >
            {iq}
          </div>
          <div style={{ display: 'flex', fontSize: 52 * scale, textShadow: SHADOW }}>
            {t(`iqBand${iqBand}`)}
          </div>
        </div>
      )}
      <div
        style={{
          display: 'flex',
          fontSize: 44 * scale,
          lineHeight: 1.25,
          color: card.kind === 'greeting' ? '#ffffff' : '#ffd27a',
          textShadow: SHADOW,
        }}
      >
        {iq === null ? body : t('iqScale')}
      </div>
      {author && iq === null && (
        <div style={{ display: 'flex', fontSize: 36 * scale, opacity: 0.9, textShadow: SHADOW }}>
          {author}
        </div>
      )}
    </div>
  );

  const framed = (
    <div
      style={{
        display: 'flex',
        position: 'relative',
        width: 900,
        height: 1350,
        justifyContent: 'center',
        color: '#ffffff',
        fontFamily: 'Inter',
        background: backdrop,
      }}
    >
      <img
        alt=""
        src={art}
        width={900}
        height={1350}
        style={{ position: 'absolute', top: 0, left: 0 }}
      />
      <div style={{ display: 'flex', marginTop: textTop }}>{text(1, 720)}</div>
      <div
        style={{
          position: 'absolute',
          bottom: 36,
          left: 0,
          width: 900,
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <CardFooter text={foot} scale={0.9} />
      </div>
    </div>
  );

  const image = frame ? (
    framed
  ) : story ? (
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
      <div style={{ display: 'flex', marginTop: 46 }}>{brand(40)}</div>
      <div
        style={{
          display: 'flex',
          position: 'relative',
          marginTop: 30,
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
        <div style={{ display: 'flex', marginTop: textTop }}>{text(1, 720)}</div>
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 30,
          width: 760,
          height: 170,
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
      <div style={{ display: 'flex', marginTop: 22 }}>
        <CardFooter text={foot} scale={0.85} />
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
      {/* The card itself on the left, its text inside the template's frame (as in the app). */}
      <div
        style={{
          display: 'flex',
          width: 420,
          height: 630,
          position: 'relative',
          justifyContent: 'center',
        }}
      >
        <img
          alt=""
          src={art}
          width={420}
          height={630}
          style={{ position: 'absolute', top: 0, left: 0 }}
        />
        <div style={{ display: 'flex', marginTop: textTop * 0.46 }}>{text(0.46, 340)}</div>
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'flex-start',
          gap: 26,
          padding: '0 60px',
          width: 780,
        }}
      >
        {brand(26)}
        <div style={{ display: 'flex', fontSize: 54, lineHeight: 1.1, textShadow: SHADOW }}>
          {author ? t('from', { name: author }) : t('ready')}
        </div>
        <div
          style={{
            display: 'flex',
            padding: '12px 28px',
            borderRadius: 999,
            background: 'linear-gradient(90deg, #8f7bff, #ff6b8b)',
            fontSize: 28,
          }}
        >
          {t('cta')}
        </div>
        <CardFooter text={foot} scale={0.7} align="flex-start" />
      </div>
    </div>
  );

  const font = await loadFont();
  return cachedPng(
    `card:${variant}:${JSON.stringify(card)}:${JSON.stringify(foot)}`,
    () =>
      new ImageResponse(image, {
        ...(frame ? { width: 900, height: 1350 } : CARD_SIZES[variant as CardVariant]),
        fonts: [{ name: 'Inter', data: font, weight: 700, style: 'normal' }],
      }),
  );
}
