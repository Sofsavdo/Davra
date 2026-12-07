import { setRequestLocale } from 'next-intl/server';
import { LetterWrite } from '@/components/letter-write';

export default async function LetterBoxPage({
  params,
}: {
  params: Promise<{ locale: string; publicId: string }>;
}) {
  const { locale, publicId } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <LetterWrite publicId={publicId} />
    </main>
  );
}
