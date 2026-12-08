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
          width={story ? 720 : 340}
          height={story ? 600 : 283}
          viewBox="0 0 360 300"
          style={{ display: 'flex' }}
        >
          <rect width="360" height="300" rx="28" fill="#bfe6ff" />
          <circle cx="318" cy="46" r="18" fill="#fff3b0" />
          <ellipse cx="70" cy="112" rx="38" ry="14" fill="#ffffff" />
          <ellipse cx="300" cy="126" rx="30" ry="11" fill="#ffffff" />
          <path
            d="M-10 270 L58 168 L96 146 L168 270 Z"
            fill="#8a5a8e"
            stroke="#2b2140"
            strokeWidth="2.4"
          />
          <path
            d="M190 270 L262 156 L300 138 L372 270 Z"
            fill="#8a5a8e"
            stroke="#2b2140"
            strokeWidth="2.4"
          />
          <path
            d="M180 84 L150 126 L132 150 L98 210 L40 270 L330 270 L268 214 L240 170 L214 128 Z"
            fill="#8a5a8e"
            stroke="#2b2140"
            strokeWidth="2.8"
          />
          <path
            d="M180 84 L150 126 L132 150 L98 210 L40 270 L152 270 L170 196 L176 132 Z"
            fill="#e8996a"
            stroke="#2b2140"
            strokeWidth="2.8"
          />
          <path
            d="M180 84 L150 126 L163 120 L171 138 L181 122 L192 142 L203 122 L214 128 Z"
            fill="#ffffff"
            stroke="#2b2140"
            strokeWidth="2.2"
          />
          <path
            d="M0 268 Q60 250 120 262 T240 262 T360 256 L360 300 L0 300 Z"
            fill="#6bb44a"
            stroke="#2b2140"
            strokeWidth="2.4"
          />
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
