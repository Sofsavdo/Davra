import { setRequestLocale } from 'next-intl/server';
import { RoomLobby } from '@/components/room-lobby';

export default async function RoomPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <RoomLobby />
    </main>
  );
}
