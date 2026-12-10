'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { PageSkeleton } from './page-skeleton';

/**
 * Shown when the server could not reach the API while rendering (a deploy restarts it for a few
 * seconds). It keeps the page's skeleton and asks the server to render again, instead of telling
 * the person that a real page "was not found".
 */
export function ServerRefresh() {
  const router = useRouter();
  useEffect(() => {
    const id = window.setInterval(() => router.refresh(), 2500);
    return () => window.clearInterval(id);
  }, [router]);
  return <PageSkeleton />;
}
