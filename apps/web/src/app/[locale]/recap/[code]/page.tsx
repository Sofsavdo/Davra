import { setRequestLocale } from 'next-intl/server';
import { RecapView } from '@/components/recap-view';

export default async function RecapPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <RecapView code={code} />
    </main>
  );
}
