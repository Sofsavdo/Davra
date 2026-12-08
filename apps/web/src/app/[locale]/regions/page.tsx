import { setRequestLocale } from 'next-intl/server';
import { RegionsView } from '@/components/regions-view';

export default async function RegionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <RegionsView />
    </main>
  );
}
