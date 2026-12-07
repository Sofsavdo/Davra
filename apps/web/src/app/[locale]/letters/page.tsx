import { setRequestLocale } from 'next-intl/server';
import { LettersInbox } from '@/components/letters-inbox';

export default async function LettersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <LettersInbox />
    </main>
  );
}
