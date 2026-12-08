import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';
import { fetchMilestone } from '@/lib/server-api';

// Milestone Story card (TZ 2.2): 1 mln / 3 mln players, for the player who crosses it.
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
  const award = await fetchMilestone(publicId);
  if (!award) return new Response('Not found', { status: 404 });

  const t = await getTranslations({ locale: award.lang, namespace: 'milestone' });
  const story = variant === 'story';
  const number = new Intl.NumberFormat('en-US').format(award.playerNumber).replaceAll(',', ' ');

  const image = (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: story ? 'space-between' : 'center',
        alignItems: 'center',
        background: 'linear-gradient(160deg, #78350f 0%, #f59e0b 50%, #7c3aed 100%)',
        color: '#fffbeb',
        padding: story ? '160px 90px' : '50px 80px',
        textAlign: 'center',
        fontFamily: 'Inter',
      }}
    >
      <div style={{ display: 'flex', fontSize: story ? 56 : 34, opacity: 0.9 }}>Davra</div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: story ? 40 : 18,
        }}
      >
        <div style={{ display: 'flex', fontSize: story ? 64 : 38 }}>{t('player')}</div>
        <div style={{ display: 'flex', fontSize: story ? 190 : 110, lineHeight: 1.05 }}>
          {number}
        </div>
        <div style={{ display: 'flex', fontSize: story ? 88 : 54 }}>{award.displayName}</div>
        <div style={{ display: 'flex', fontSize: story ? 48 : 30, opacity: 0.92, maxWidth: 900 }}>
          {t('thanks')}
        </div>
      </div>
      {story ? (
        <div
          style={{
            display: 'flex',
            width: 760,
            height: 220,
            border: '8px dashed #fffbeb',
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
