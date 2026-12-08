import { setRequestLocale } from 'next-intl/server';
import { ReactionView } from '@/components/reaction-view';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <ReactionView />
    </main>
  );
}
