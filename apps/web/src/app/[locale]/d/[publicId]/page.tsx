import { setRequestLocale } from 'next-intl/server';
import { DuelView } from '@/components/duel-view';

export default async function DuelPage({
  params,
}: {
  params: Promise<{ locale: string; publicId: string }>;
}) {
  const { locale, publicId } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <DuelView publicId={publicId} />
    </main>
  );
}
