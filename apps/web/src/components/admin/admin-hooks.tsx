'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { adminApi, cabinetApi } from '@/lib/admin';
import { useAdmin } from './admin-context';

/** Loads a GET endpoint; `reload` refetches after a mutation. */
export function useLoad<T>(path: string | null, base: 'admin' | 'cabinet' = 'admin') {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    (base === 'cabinet' ? cabinetApi : adminApi)<T>('GET', path).then(
      (d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      },
      (e) => !cancelled && setError(e),
    );
    return () => {
      cancelled = true;
    };
  }, [path, tick, base]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, error, reload };
}

/** Runs a mutation, sending (and consuming) the header 2FA code when `critical`. */
export function useAction(reload: () => void, base: 'admin' | 'cabinet' = 'admin') {
  const { totp, takeTotp, notify } = useAdmin();
  const tt = useTranslations('admin');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (
      method: 'POST' | 'PUT' | 'DELETE',
      path: string,
      body?: unknown,
      critical = false,
    ): Promise<boolean> => {
      setError(null);
      setBusy(true);
      try {
        await (base === 'cabinet' ? cabinetApi : adminApi)(
          method,
          path,
          body,
          critical ? totp : undefined,
        );
        if (critical) takeTotp();
        reload();
        notify(tt('toast.saved'));
        return true;
      } catch (e) {
        if (critical) takeTotp();
        setError(e);
        notify(tt('toast.failed'), 'error');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [totp, takeTotp, reload, base, notify, tt],
  );
  return { run, error, busy };
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="admin-table">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Client-side paging over an already loaded list. */
export function usePaged<T>(items: T[], size = 20) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pages - 1);
  return {
    rows: items.slice(current * size, (current + 1) * size),
    pager: { page: current, pages, setPage },
  };
}

export function Pager({
  page,
  pages,
  setPage,
}: {
  page: number;
  pages: number;
  setPage: (p: number) => void;
}) {
  const t = useTranslations('admin.pager');
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="pagination" data-testid="pager">
      <button
        type="button"
        className="secondary"
        disabled={page === 0}
        onClick={() => setPage(page - 1)}
      >
        <ChevronLeft size={16} aria-hidden="true" /> {t('prev')}
      </button>
      <span>{t('page', { page: page + 1, pages })}</span>
      <button
        type="button"
        className="secondary"
        disabled={page >= pages - 1}
        onClick={() => setPage(page + 1)}
      >
        {t('next')} <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
