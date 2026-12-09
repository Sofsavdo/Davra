import { setRequestLocale } from 'next-intl/server';
import { IqView } from '@/components/iq-view';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <IqView />
    </main>
  );
}
