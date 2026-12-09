import { setRequestLocale } from 'next-intl/server';
import { TasksView } from '@/components/tasks-card';

export default async function TasksPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <TasksView />
    </main>
  );
}
