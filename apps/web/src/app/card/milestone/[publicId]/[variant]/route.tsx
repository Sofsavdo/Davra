import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';
import { CardFooter, footerText } from '@/lib/card-footer';
import { CARD_SIZES, type CardVariant, loadArt, loadFont, cachedPng } from '@/lib/og';
import { fetchMilestone } from '@/lib/server-api';

// Milestone Story card (TZ 2.2): 1 mln / 3 mln players, for the player who crosses it.
// Drawn over the trophy art (assets/cards/result.jpg); the number sits in the open sky above it.

const SHADOW = '0 6px 24px rgba(10, 4, 40, 0.8)';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ publicId: string; variant: string }> },
) {
  const { publicId, variant } = await params;
  if (!(variant in CARD_SIZES)) return new Response('Not found', { status: 404 });
  const award = await fetchMilestone(publicId);
  if (!award) return new Response('Not found', { status: 404 });

  const t = await getTranslations({ locale: award.lang, namespace: 'milestone' });
  const story = variant === 'story';
  const foot = await footerText(award.lang);
  const number = new Intl.NumberFormat('en-US').format(award.playerNumber).replaceAll(',', ' ');
  const art = await loadArt('result');

  const words = (scale: number, align: 'center' | 'flex-start') => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: align,
        gap: 20 * scale,
        textAlign: align === 'center' ? 'center' : 'left',
      }}
    >
      <div
        style={{
          display: 'flex',
          padding: `${10 * scale}px ${30 * scale}px`,
          borderRadius: 999,
          background: 'rgba(255,255,255,0.16)',
          border: '2px solid rgba(255,255,255,0.4)',
          fontSize: 38 * scale,
          letterSpacing: 2,
        }}
      >
        DAVRA
      </div>
      <div style={{ display: 'flex', fontSize: 56 * scale, textShadow: SHADOW }}>{t('player')}</div>
      <div
        style={{
          display: 'flex',
          fontSize: 170 * scale,
          lineHeight: 1,
          color: '#ffd27a',
          textShadow: '0 8px 40px rgba(255, 176, 32, 0.55)',
        }}
      >
        {number}
      </div>
      <div style={{ display: 'flex', fontSize: 78 * scale, textShadow: SHADOW }}>
        {award.displayName}
      </div>
      <div
        style={{
          display: 'flex',
          fontSize: 40 * scale,
          opacity: 0.92,
          maxWidth: 860 * scale,
          textShadow: SHADOW,
        }}
      >
        {t('thanks')}
      </div>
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
        color: '#fffbeb',
        fontFamily: 'Inter',
        position: 'relative',
        background: '#1b1060',
      }}
    >
      <img
        alt=""
        src={art}
        width={1280}
        height={1920}
        style={{ position: 'absolute', top: 0, left: -100 }}
      />
      <div style={{ display: 'flex', marginTop: 170, padding: '0 90px' }}>{words(1, 'center')}</div>
      <div
        style={{
          position: 'absolute',
          bottom: 230,
          left: 160,
          width: 760,
          height: 200,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 50,
          border: '7px dashed rgba(255,251,235,0.95)',
          background: 'rgba(20,10,60,0.45)',
          fontSize: 54,
        }}
      >
        {t('linkHere')}
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 60,
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <CardFooter text={foot} />
      </div>
    </div>
  ) : (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        color: '#fffbeb',
        fontFamily: 'Inter',
        background: 'linear-gradient(120deg, #120a2e 0%, #2a1a7a 100%)',
      }}
    >
      <div style={{ display: 'flex', width: 420, height: 630 }}>
        <img alt="" src={art} width={420} height={630} />
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '0 60px',
          width: 780,
          gap: 20,
        }}
      >
        {words(0.55, 'flex-start')}
        <div style={{ display: 'flex', fontSize: 28, opacity: 0.9 }}>{t('cta')}</div>
        <CardFooter text={foot} scale={0.7} align="flex-start" />
      </div>
    </div>
  );

  const font = await loadFont();
  return cachedPng(
    `milestone:${variant}:${JSON.stringify(award)}:${JSON.stringify(foot)}`,
    () =>
      new ImageResponse(image, {
        ...CARD_SIZES[variant as CardVariant],
        fonts: [{ name: 'Inter', data: font, weight: 700, style: 'normal' }],
      }),
  );
}
