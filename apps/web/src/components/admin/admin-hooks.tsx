'use client';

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
  const { totp, takeTotp } = useAdmin();
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(
    async (
      method: 'POST' | 'PUT' | 'DELETE',
      path: string,
      body?: unknown,
      critical = false,
    ): Promise<boolean> => {
      setError(null);
      try {
        await (base === 'cabinet' ? cabinetApi : adminApi)(
          method,
          path,
          body,
          critical ? totp : undefined,
        );
        if (critical) takeTotp();
        reload();
        return true;
      } catch (e) {
        if (critical) takeTotp();
        setError(e);
        return false;
      }
    },
    [totp, takeTotp, reload, base],
  );
  return { run, error };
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
