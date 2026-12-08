import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';
import { fetchPublicQuiz } from '@/lib/server-api';

// Share cards (TZ 2.2, 13.1.5): Story 1080×1920 with a "link here" frame, preview 1200×630.
// Rendered by Satori + resvg (bundled in next/og). Inter covers Latin, Uzbek and Cyrillic.

const SIZES = {
  story: { width: 1080, height: 1920 },
  preview: { width: 1200, height: 630 },
} as const;
type Variant = keyof typeof SIZES;

let font: Promise<Buffer> | null = null;
const loadFont = () => (font ??= readFile(join(process.cwd(), 'assets/fonts/Inter-Bold.otf')));

const BG = 'linear-gradient(160deg, #1e3a8a 0%, #2563eb 55%, #7c3aed 100%)';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ publicId: string; variant: string }> },
) {
  const { publicId, variant } = await params;
  if (!(variant in SIZES)) return new Response('Not found', { status: 404 });
  const quiz = await fetchPublicQuiz(publicId);
  if (!quiz) return new Response('Not found', { status: 404 });

  const t = await getTranslations({ locale: quiz.lang, namespace: 'card' });
  const title = t('title', { name: quiz.authorName });
  const subtitle = t('subtitle', { count: quiz.questionCount });
  const size = SIZES[variant as Variant];
  const story = variant === 'story';

  const body = (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: story ? 'space-between' : 'center',
        alignItems: 'center',
        background: BG,
        color: '#ffffff',
        padding: story ? '160px 90px' : '60px 80px',
        textAlign: 'center',
        fontFamily: 'Inter',
      }}
    >
      <div style={{ display: 'flex', fontSize: story ? 56 : 36, opacity: 0.85 }}>Davra</div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: story ? 40 : 24,
        }}
      >
        <svg
          width={story ? 640 : 300}
          height={story ? 430 : 200}
          viewBox="0 0 320 215"
          style={{ display: 'flex' }}
        >
          <path d="M0 215 L90 105 L135 160 L190 80 L320 215 Z" fill="#8f9be0" opacity="0.5" />
          <path d="M160 14 L16 215 L304 215 Z" fill="#a9b4e8" />
          <path d="M160 14 L128 62 L146 54 L160 70 L174 54 L192 62 Z" fill="#ffffff" />
          <path d="M160 14 L160 -6 L184 2 L160 8 Z" fill="#ff6b6b" />
          <circle cx="104" cy="170" r="9" fill="#ffd54a" />
          <circle cx="212" cy="135" r="9" fill="#ffb020" />
          <circle cx="150" cy="92" r="10" fill="#ffd54a" />
        </svg>
        <div style={{ display: 'flex', fontSize: story ? 96 : 64, lineHeight: 1.15 }}>{title}</div>
        <div style={{ display: 'flex', fontSize: story ? 48 : 32, opacity: 0.85 }}>{subtitle}</div>
      </div>
      {story ? (
        <div
          style={{
            display: 'flex',
            width: 760,
            height: 220,
            border: '8px dashed rgba(255,255,255,0.9)',
            borderRadius: 48,
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 56,
          }}
        >
          {t('linkHere')}
        </div>
      ) : (
        <div style={{ display: 'flex', marginTop: 40, fontSize: 32, opacity: 0.9 }}>{t('cta')}</div>
      )}
    </div>
  );

  return new ImageResponse(body, {
    ...size,
    fonts: [{ name: 'Inter', data: await loadFont(), weight: 700, style: 'normal' }],
    headers: { 'Cache-Control': 'public, max-age=300, s-maxage=86400' },
  });
}
