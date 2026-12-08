import { setRequestLocale } from 'next-intl/server';
import { RoomView } from '@/components/room-view';

export default async function RoomCodePage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <RoomView code={code.toUpperCase()} />
    </main>
  );
}
