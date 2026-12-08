import { setRequestLocale } from 'next-intl/server';
import { MemoryView } from '@/components/memory-view';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <MemoryView />
    </main>
  );
}
