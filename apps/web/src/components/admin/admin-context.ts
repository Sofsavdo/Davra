'use client';

import { createContext, useContext } from 'react';
import { type AdminMe, type SectionId } from '@/lib/admin';

interface AdminCtx {
  me: AdminMe;
  /** The 2FA code typed in the header; sent with critical actions, then cleared. */
  totp: string;
  takeTotp: () => void;
  /** Opens another section of the panel (used by the "needs attention" links). */
  go: (section: SectionId) => void;
  /** Shows a short confirmation at the bottom of the screen ("Saved"). */
  notify: (message: string, tone?: 'ok' | 'error') => void;
}

export const AdminContext = createContext<AdminCtx | null>(null);

export function useAdmin(): AdminCtx {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin outside AdminContext');
  return ctx;
}
