import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';
import { CARD_SIZES, type CardVariant, loadArt, loadFont, cachedPng } from '@/lib/og';
import { CardFooter, footerText } from '@/lib/card-footer';
import { fetchPublicQuiz } from '@/lib/server-api';

// Share cards (TZ 2.2, 13.1.5): Story 1080×1920 with a "link here" frame, preview 1200×630.
// Rendered by Satori + resvg (bundled in next/og) over generated art (assets/cards/quiz-story.jpg).

const SHADOW = '0 6px 24px rgba(20, 6, 60, 0.65)';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ publicId: string; variant: string }> },
) {
  const { publicId, variant } = await params;
  if (!(variant in CARD_SIZES)) return new Response('Not found', { status: 404 });
  const quiz = await fetchPublicQuiz(publicId);
  if (!quiz) return new Response('Not found', { status: 404 });

  const t = await getTranslations({ locale: quiz.lang, namespace: 'card' });
  const title = t('title', { name: quiz.authorName });
  const subtitle = t('subtitle', { count: quiz.questionCount });
  // The hook under the link frame: "be the first" on an empty test, social proof after (TZ 2.2).
  const hook =
    quiz.friendsAnswered > 0 ? t('hookSome', { count: quiz.friendsAnswered }) : t('hookFirst');
  const foot = await footerText(quiz.lang);
  const size = CARD_SIZES[variant as CardVariant];
  const story = variant === 'story';
  const bg = await loadArt('quiz-story');

  const brand = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: story ? '14px 34px' : '10px 24px',
        borderRadius: 999,
        background: 'rgba(255,255,255,0.16)',
        border: '2px solid rgba(255,255,255,0.4)',
        fontSize: story ? 44 : 28,
        letterSpacing: 2,
      }}
    >
      DAVRA
    </div>
  );

  const body = story ? (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        color: '#ffffff',
        fontFamily: 'Inter',
        position: 'relative',
        background: '#271071',
      }}
    >
      {/* The art is lowered so a long three-line title stays in clear sky above the peak. */}
      <img
        alt=""
        src={bg}
        width={1080}
        height={1920}
        style={{ position: 'absolute', top: 280, left: 0 }}
      />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 34,
          marginTop: 100,
          padding: '0 80px',
          textAlign: 'center',
        }}
      >
        {brand}
        <div style={{ display: 'flex', fontSize: 84, lineHeight: 1.08, textShadow: SHADOW }}>
          {title}
        </div>
        <div style={{ display: 'flex', fontSize: 50, color: '#ffd27a', textShadow: SHADOW }}>
          {t('question')}
        </div>
        <div
          style={{
            display: 'flex',
            padding: '14px 36px',
            borderRadius: 999,
            background: 'linear-gradient(90deg, #ffb020, #ff6b8b)',
            fontSize: 42,
            boxShadow: '0 10px 30px rgba(255, 107, 139, 0.45)',
          }}
        >
          {subtitle}
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 500,
          display: 'flex',
          width: '100%',
          justifyContent: 'center',
          fontSize: 50,
          textShadow: SHADOW,
        }}
      >
        {hook}
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 250,
          left: 160,
          width: 760,
          height: 230,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 60,
          border: '8px dashed rgba(255,255,255,0.95)',
          background: 'rgba(255,255,255,0.12)',
          fontSize: 58,
          textShadow: SHADOW,
        }}
      >
        {t('linkHere')}
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 50,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
          width: '100%',
          fontSize: 34,
        }}
      >
        <div style={{ display: 'flex', opacity: 0.9 }}>{t('cta')}</div>
        {/* The bot's address for anyone who cannot tap the sticker, and the sponsor. */}
        <CardFooter text={foot} />
      </div>
    </div>
  ) : (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        color: '#ffffff',
        fontFamily: 'Inter',
        position: 'relative',
        background: '#1a0f3d',
      }}
    >
      <img
        alt=""
        src={bg}
        width={720}
        height={1280}
        style={{ position: 'absolute', top: -150, left: 480 }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          display: 'flex',
          background:
            'linear-gradient(90deg, rgba(26,15,61,1) 0%, rgba(26,15,61,1) 40%, rgba(26,15,61,0) 75%)',
        }}
      />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'flex-start',
          gap: 26,
          padding: '0 70px',
          width: 760,
          height: '100%',
        }}
      >
        {brand}
        <div style={{ display: 'flex', fontSize: 66, lineHeight: 1.08, textShadow: SHADOW }}>
          {title}
        </div>
        <div style={{ display: 'flex', fontSize: 32, color: '#ffd27a' }}>{subtitle}</div>
        <div
          style={{
            display: 'flex',
            alignSelf: 'flex-start',
            padding: '14px 30px',
            borderRadius: 999,
            background: 'linear-gradient(90deg, #8f7bff, #ff6b8b)',
            fontSize: 30,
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
    `quiz:${variant}:${JSON.stringify(quiz)}:${JSON.stringify(foot)}`,
    () =>
      new ImageResponse(body, {
        ...size,
        fonts: [{ name: 'Inter', data: font, weight: 700, style: 'normal' }],
      }),
  );
}
