import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';
import { fetchPublicCard } from '@/lib/server-api';

// Greeting and result cards (TZ 4.3): the same Satori renderer as the quiz cards (TZ 2.2).
const SIZES = {
  story: { width: 1080, height: 1920 },
  preview: { width: 1200, height: 630 },
} as const;
type Variant = keyof typeof SIZES;

let font: Promise<Buffer> | null = null;
const loadFont = () => (font ??= readFile(join(process.cwd(), 'assets/fonts/Inter-Bold.otf')));

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ publicId: string; variant: string }> },
) {
  const { publicId, variant } = await params;
  if (!(variant in SIZES)) return new Response('Not found', { status: 404 });
  const card = await fetchPublicCard(publicId);
  if (!card) return new Response('Not found', { status: 404 });

  const t = await getTranslations({ locale: card.lang, namespace: 'cardMaker' });
  const story = variant === 'story';
  const { from, to, accent } = card.style;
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

  const image = (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: story ? 'space-between' : 'center',
        alignItems: 'center',
        background: `linear-gradient(160deg, ${from} 0%, ${to} 100%)`,
        color: accent,
        padding: story ? '160px 90px' : '50px 80px',
        textAlign: 'center',
        fontFamily: 'Inter',
      }}
    >
      <div style={{ display: 'flex', fontSize: story ? 56 : 34, opacity: 0.85 }}>Davra</div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: story ? 44 : 22,
        }}
      >
        {/* Emoji would make Satori fetch Twemoji from a CDN at render time: draw a ring instead. */}
        <div
          style={{
            display: 'flex',
            width: story ? 220 : 110,
            height: story ? 220 : 110,
            borderRadius: 9999,
            border: `${story ? 18 : 10}px solid ${accent}`,
            opacity: 0.9,
          }}
        />
        <div style={{ display: 'flex', fontSize: story ? 104 : 64, lineHeight: 1.15 }}>
          {headline}
        </div>
        <div style={{ display: 'flex', fontSize: story ? 56 : 36, opacity: 0.92, maxWidth: 900 }}>
          {body}
        </div>
        {card.kind !== 'greeting' && (
          <div style={{ display: 'flex', fontSize: story ? 48 : 30, opacity: 0.85 }}>
            {card.authorName}
          </div>
        )}
      </div>
      {story ? (
        <div
          style={{
            display: 'flex',
            width: 760,
            height: 220,
            border: `8px dashed ${accent}`,
            borderRadius: 48,
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 56,
          }}
        >
          {t('linkHere')}
        </div>
      ) : (
        <div style={{ display: 'flex', marginTop: 30, fontSize: 30, opacity: 0.9 }}>{t('cta')}</div>
      )}
    </div>
  );

  return new ImageResponse(image, {
    ...SIZES[variant as Variant],
    fonts: [{ name: 'Inter', data: await loadFont(), weight: 700, style: 'normal' }],
    headers: { 'Cache-Control': 'public, max-age=300, s-maxage=86400' },
  });
}
