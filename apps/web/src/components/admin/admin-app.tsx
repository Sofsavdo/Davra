'use client';

import {
  BarChart3,
  ClipboardList,
  FileText,
  Gamepad2,
  Gift,
  LayoutDashboard,
  type LucideIcon,
  LogOut,
  Megaphone,
  PlusCircle,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCog,
  Users,
  Wallet,
  HeartPulse,
  FileSpreadsheet,
  Bell,
  BadgeCheck,
  Handshake,
  ListChecks,
  Radio,
  TrendingUp,
  TicketPercent,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  type AdminMe,
  adminApi,
  can,
  SECTIONS,
  SPONSOR_SECTIONS,
  type SectionId,
} from '@/lib/admin';
import { AdminContext } from './admin-context';
import { AdminError } from './admin-error';
import { SectionView } from './sections';
import { AlertsBadge } from './views/alerts';
import './admin-shell.css';

const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  dashboard: LayoutDashboard,
  live: Radio,
  growth: TrendingUp,
  promo: TicketPercent,
  health: HeartPulse,
  alerts: Bell,
  reviews: BadgeCheck,
  sponsors: Handshake,
  tasks: ListChecks,
  analytics: BarChart3,
  reports: FileSpreadsheet,
  users: Users,
  moderation: ShieldCheck,
  content: Gamepad2,
  broadcasts: Megaphone,
  prizes: Gift,
  recommend: Trophy,
  finance: Wallet,
  settings: Settings,
  staff: UserCog,
  audit: ScrollText,
  overview: LayoutDashboard,
  orders: ClipboardList,
  invoices: FileText,
  myPrizes: Gift,
  newOrder: PlusCircle,
};

type Phase =
  | { kind: 'loading' }
  | { kind: 'login' }
  | { kind: 'second'; challenge: string; enroll?: { secret: string; otpauthUrl: string } }
  | { kind: 'in'; me: AdminMe };

/** The admin panel shell (TZ 8): password, 2FA, forced password change, permission-filtered nav. */
export function AdminApp({ mode = 'admin' }: { mode?: 'admin' | 'sponsor' }) {
  const t = useTranslations('admin');
  const SECTION_LIST = mode === 'sponsor' ? SPONSOR_SECTIONS : SECTIONS;
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [section, setSection] = useState<SectionId>(mode === 'sponsor' ? 'overview' : 'dashboard');
  const [error, setError] = useState<unknown>(null);
  const [totp, setTotp] = useState('');
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error'; id: number } | null>(
    null,
  );
  const toastTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    window.clearTimeout(toastTimer.current);
    setToast({ message, tone, id: Date.now() });
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    const onBusy = (e: Event) => {
      const n = (e as CustomEvent<number>).detail;
      window.clearTimeout(timer);
      // a short delay keeps fast requests from flashing the bar
      if (n > 0) timer = window.setTimeout(() => setBusy(true), 150);
      else setBusy(false);
    };
    window.addEventListener('davra-admin-busy', onBusy);
    return () => {
      window.removeEventListener('davra-admin-busy', onBusy);
      window.clearTimeout(timer);
    };
  }, []);

  const loadMe = useCallback(async () => {
    try {
      const me = await adminApi<AdminMe>('GET', '/auth/me');
      setPhase({ kind: 'in', me });
      const first = SECTION_LIST.find((s) => can(me, s.permission));
      if (first) setSection(first.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setPhase({ kind: 'login' });
      else {
        setError(e);
        setPhase({ kind: 'login' });
      }
    }
  }, [SECTION_LIST]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMe();
  }, [loadMe]);

  if (phase.kind === 'loading') {
    return <p className="hint">{t('loading')}</p>;
  }
  if (phase.kind === 'login') {
    return (
      <LoginForm
        initialError={error}
        onSignedIn={() => void loadMe()}
        onStep={(step) =>
          setPhase({ kind: 'second', challenge: step.challenge, enroll: step.enroll })
        }
      />
    );
  }
  if (phase.kind === 'second') {
    return <SecondStep phase={phase} onDone={() => void loadMe()} />;
  }
  const me = phase.me;
  if (me.mustChangePassword) {
    return <ChangePassword onDone={() => void loadMe()} />;
  }

  const allowed = SECTION_LIST.filter((s) => can(me, s.permission));
  return (
    <AdminContext.Provider
      value={{ me, totp, takeTotp: () => setTotp(''), go: setSection, notify }}
    >
      <div className={`admin admin-${mode}`} aria-busy={busy}>
        <div className={busy ? 'admin-busy on' : 'admin-busy'} aria-hidden="true" />
        {toast && (
          <div
            key={toast.id}
            className={`admin-toast ${toast.tone}`}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            data-testid="admin-toast"
          >
            {toast.message}
          </div>
        )}
        <aside className="admin-side">
          <div className="admin-brand">
            <Sparkles size={22} aria-hidden="true" />
            <strong>Davra</strong>
            <span className="chip muted">
              {mode === 'sponsor' ? t('sponsorTitle') : t('title')}
            </span>
          </div>
          <nav className="admin-nav" aria-label={t('nav.label')}>
            {allowed.map((s, i) => {
              const Icon = SECTION_ICONS[s.id];
              const group = 'group' in s ? s.group : null;
              const prev = allowed[i - 1];
              const newGroup = group && (!prev || !('group' in prev) || prev.group !== group);
              return (
                <Fragment key={s.id}>
                  {newGroup && <span className="admin-nav-group">{t(`navGroups.${group}`)}</span>}
                  <button
                    className={s.id === section ? 'tab on' : 'tab'}
                    aria-current={s.id === section ? 'page' : undefined}
                    onClick={() => {
                      setSection(s.id);
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{t(`nav.${s.id}`)}</span>
                    {s.id === 'alerts' && <AlertsBadge />}
                  </button>
                </Fragment>
              );
            })}
          </nav>
        </aside>
        <div className="admin-content">
          <header className="admin-bar">
            <span className="avatar" aria-hidden="true">
              {me.displayName.trim().charAt(0).toUpperCase()}
            </span>
            <span className="admin-who">
              <strong>{me.displayName}</strong>
              <span className="hint">{me.roles.join(', ')}</span>
            </span>
            {me.twoFactor !== false && (
              <label className="admin-totp">
                <span className="hint">{t('reauth.label')}</span>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={totp}
                  onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
                  aria-label={t('reauth.label')}
                />
              </label>
            )}
            <button
              className="link-button"
              onClick={async () => {
                await adminApi('POST', '/auth/logout').catch(() => undefined);
                setPhase({ kind: 'login' });
              }}
            >
              <LogOut size={16} aria-hidden="true" /> {t('logout')}
            </button>
          </header>
          <main className="admin-main">
            {allowed.some((s) => s.id === section) ? (
              <SectionView section={section} />
            ) : (
              <p className="hint">{t('noAccess')}</p>
            )}
          </main>
        </div>
      </div>
    </AdminContext.Provider>
  );
}

function LoginForm({
  onStep,
  onSignedIn,
  initialError,
}: {
  onSignedIn: () => void;
  onStep: (s: { challenge: string; enroll?: { secret: string; otpauthUrl: string } }) => void;
  initialError: unknown;
}) {
  const t = useTranslations('admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(initialError);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const step = await adminApi<{
        step: 'totp' | 'enroll' | 'session';
        challenge: string;
        enroll?: { secret: string; otpauthUrl: string };
      }>('POST', '/auth/login', { email, password });
      if (step.step === 'session') onSignedIn();
      else onStep(step);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack admin-login" onSubmit={submit}>
      <h1>{t('login.title')}</h1>
      <label>
        {t('login.email')}
        <input
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      <label>
        {t('login.password')}
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      <AdminError error={error} />
      <button className="button primary" disabled={busy}>
        {t('login.submit')}
      </button>
    </form>
  );
}

function SecondStep({
  phase,
  onDone,
}: {
  phase: { challenge: string; enroll?: { secret: string; otpauthUrl: string } };
  onDone: () => void;
}) {
  const t = useTranslations('admin');
  const [code, setCode] = useState('');
  const [error, setError] = useState<unknown>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await adminApi('POST', '/auth/verify', { challenge: phase.challenge, code });
      onDone();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <form className="card stack admin-login" onSubmit={submit}>
      <h1>{t('totp.title')}</h1>
      {phase.enroll ? (
        <>
          <p className="hint">{t('totp.enroll')}</p>
          <code className="code" data-testid="totp-secret">
            {phase.enroll.secret}
          </code>
          <p className="hint">
            <a href={phase.enroll.otpauthUrl}>{t('totp.openApp')}</a>
          </p>
        </>
      ) : (
        <p className="hint">{t('totp.enter')}</p>
      )}
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        aria-label={t('totp.code')}
        required
      />
      <AdminError error={error} />
      <button className="button primary">{t('totp.submit')}</button>
    </form>
  );
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const t = useTranslations('admin');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<unknown>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await adminApi('POST', '/auth/change-password', { current, next });
      onDone();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <form className="card stack admin-login" onSubmit={submit}>
      <h1>{t('password.title')}</h1>
      <p className="hint">{t('password.hint')}</p>
      <label>
        {t('password.current')}
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
      </label>
      <label>
        {t('password.next')}
        <input
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
        />
      </label>
      <AdminError error={error} />
      <button className="button primary">{t('password.submit')}</button>
    </form>
  );
}
