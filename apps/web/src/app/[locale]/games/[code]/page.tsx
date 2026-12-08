import { setRequestLocale } from 'next-intl/server';
import { ExternalGamePlay } from '@/components/external-game-play';

export default async function GamePlayPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <ExternalGamePlay code={code} />
    </main>
  );
}
