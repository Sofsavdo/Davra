'use client';

import { ChevronDown, Plus } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useAdmin } from './admin-context';

/** Tabs inside one section: only the open tab is rendered, so long sections stay short and fast. */
export function SubTabs({
  tabs,
  initial,
}: {
  tabs: { id: string; label: string; badge?: number; content: ReactNode }[];
  initial?: string;
}) {
  const [open, setOpen] = useState(initial ?? tabs[0]?.id);
  const current = tabs.find((x) => x.id === open) ?? tabs[0];
  return (
    <div className="admin-subtabs">
      <div className="admin-subtabs-bar" role="tablist">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={x.id === current?.id}
            className={x.id === current?.id ? 'on' : ''}
            onClick={() => setOpen(x.id)}
          >
            {x.label}
            {x.badge !== undefined && <span className="admin-subtabs-badge">{x.badge}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="stack">
        {current?.content}
      </div>
    </div>
  );
}

/** A create/edit form folded behind one button until it is needed. */
export function Collapsible({
  label,
  children,
  defaultOpen = false,
  testId,
}: {
  label: string;
  children: ReactNode;
  defaultOpen?: boolean;
  testId?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={open ? 'admin-fold open' : 'admin-fold'} data-testid={testId}>
      <button
        type="button"
        className="admin-fold-head"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? (
          <ChevronDown size={16} aria-hidden="true" />
        ) : (
          <Plus size={16} aria-hidden="true" />
        )}
        {label}
      </button>
      {open && <div className="admin-fold-body stack">{children}</div>}
    </div>
  );
}

/** A "type your 2FA code above" hint, hidden when the server runs without admin 2FA. */
export function TotpHint({ children }: { children: ReactNode }) {
  const { me } = useAdmin();
  if (me?.twoFactor === false) return null;
  return <p className="hint">{children}</p>;
}
