import { getTranslations } from 'next-intl/server';

/**
 * Bottom of every share card (TZ 2.2): the bot's address, written out so anyone can find it, and a
 * small sponsor line. The sponsor comes from `CARD_SPONSOR` (e.g. `Sellzen.uz`); empty means none,
 * so any sponsor can take the place (multi-sponsor rule).
 */
export interface FooterText {
  bot: string;
  sponsor: string | null;
}

export async function footerText(locale: string): Promise<FooterText> {
  const t = await getTranslations({ locale, namespace: 'shareCard' });
  const bot =
    process.env.TELEGRAM_BOT_USERNAME ??
    process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ??
    'Davra_robot';
  const sponsor = process.env.CARD_SPONSOR?.trim();
  return { bot: `t.me/${bot}`, sponsor: sponsor ? t('sponsor', { name: sponsor }) : null };
}

export function CardFooter({
  text,
  scale = 1,
  align = 'center',
}: {
  text: FooterText;
  scale?: number;
  align?: 'center' | 'flex-start';
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: align, gap: 10 * scale }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12 * scale,
          padding: `${10 * scale}px ${26 * scale}px`,
          borderRadius: 999,
          background: 'rgba(14, 8, 40, 0.55)',
          border: '2px solid rgba(255,255,255,0.35)',
          fontSize: 38 * scale,
          color: '#ffffff',
        }}
      >
        {/* Telegram's paper plane, drawn so the card needs no icon file. */}
        <svg width={34 * scale} height={34 * scale} viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="12" fill="#2aabee" />
          <path
            d="M5.5 11.8l11-4.3c.5-.2 1 .1.8.9l-1.9 8.8c-.1.6-.5.8-1 .5l-2.8-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-2.9 5.3-4.8c.2-.2 0-.3-.3-.1l-6.5 4.1-2.8-.9c-.6-.2-.6-.6.1-.9z"
            fill="#fff"
          />
        </svg>
        {text.bot}
      </div>
      {text.sponsor && (
        <div
          style={{
            display: 'flex',
            fontSize: 24 * scale,
            color: 'rgba(255,255,255,0.8)',
            textShadow: '0 2px 8px rgba(10,5,30,0.9)',
          }}
        >
          {text.sponsor}
        </div>
      )}
    </div>
  );
}
