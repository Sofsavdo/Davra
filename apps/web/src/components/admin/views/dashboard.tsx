'use client';

import { Activity, Flag, Gift, Mail, MessageSquare, Send, UserPlus, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { AdminError } from '../admin-error';
import { useLoad } from '../admin-hooks';

interface DashboardData {
  periodDays: number;
  users: {
    total: number;
    new: number;
    dau: number;
    wau: number;
    mau: number;
    telegramShare: number;
    webShare: number;
    referredShare: number;
  };
  sources: { source: string; users: number }[];
  activity: { quizzesPublished: number; answers: number; letters: number };
  moderation: { heldLetters: number; hiddenQuizzes: number; reportsLast7Days: number };
}

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
const num = (v: number) => new Intl.NumberFormat('en-US').format(v).replace(/,/g, ' ');

export function Kpi({
  icon,
  label,
  value,
  sub,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="kpi">
      <span className="kpi-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="kpi-label">{label}</span>
      <strong className="kpi-value">{value}</strong>
      {sub && <span className="kpi-sub">{sub}</span>}
    </div>
  );
}

/** Spec 5: KPI row (DAU/WAU/MAU, new users, ...) and a source breakdown with bars. */
export function Dashboard() {
  const t = useTranslations('admin.dashboard');
  const { data, error } = useLoad<DashboardData>('/dashboard');
  const top = data?.sources.reduce((m, s) => Math.max(m, s.users), 0) ?? 0;
  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <AdminError error={error} />
      {data && (
        <>
          <div className="kpi-grid">
            <Kpi icon={<Users size={18} />} label={t('dau')} value={num(data.users.dau)} />
            <Kpi icon={<Users size={18} />} label={t('wau')} value={num(data.users.wau)} />
            <Kpi icon={<Users size={18} />} label={t('mau')} value={num(data.users.mau)} />
            <Kpi
              icon={<UserPlus size={18} />}
              label={t('newUsers', { days: data.periodDays })}
              value={num(data.users.new)}
              sub={t('referred', { share: pct(data.users.referredShare) })}
            />
            <Kpi icon={<Users size={18} />} label={t('total')} value={num(data.users.total)} />
            <Kpi
              icon={<Send size={18} />}
              label={t('telegram')}
              value={pct(data.users.telegramShare)}
              sub={t('web', { share: pct(data.users.webShare) })}
            />
            <Kpi
              icon={<Activity size={18} />}
              label={t('quizzes')}
              value={num(data.activity.quizzesPublished)}
            />
            <Kpi
              icon={<MessageSquare size={18} />}
              label={t('answers')}
              value={num(data.activity.answers)}
            />
            <Kpi
              icon={<Mail size={18} />}
              label={t('letters')}
              value={num(data.activity.letters)}
            />
            <Kpi
              icon={<Flag size={18} />}
              label={t('held')}
              value={num(data.moderation.heldLetters)}
              sub={t('hidden', { count: data.moderation.hiddenQuizzes })}
            />
            <Kpi
              icon={<Gift size={18} />}
              label={t('reports')}
              value={num(data.moderation.reportsLast7Days)}
            />
          </div>
          <section className="card stack">
            <h3>{t('sources')}</h3>
            <ul className="bars">
              {data.sources.map((s) => (
                <li key={s.source}>
                  <span>{s.source}</span>
                  <span className="bar-track">
                    <span
                      className="bar-fill"
                      style={{ width: `${top === 0 ? 0 : (s.users / top) * 100}%` }}
                    />
                  </span>
                  <strong>{num(s.users)}</strong>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </section>
  );
}
