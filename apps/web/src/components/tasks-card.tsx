'use client';

import { Check, Send } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api, ApiError } from '@/lib/api';
import { type Progress } from '@/lib/progress';
import { fetchQuery, setQueryData } from '@/lib/query';
import { KEYS, useProgressQuery, useTasksQuery } from '@/lib/queries';
import { type TasksList, type TaskStatus, tasksApi, taskTitle, type UserTask } from '@/lib/tasks';
import { currentTelegramWebApp } from '@/lib/telegram';
import { PageSkeleton } from './page-skeleton';

/** Instagram's glyph (brand icons are not part of the icon set). */
function InstagramGlyph({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

type Note = 'notYet' | 'checkFailed' | 'tooSoon' | 'pending' | 'revoked' | 'needTelegram' | 'error';

function openLink(task: UserTask) {
  const app = currentTelegramWebApp();
  if (app && task.kind === 'telegram_channel') app.openTelegramLink(task.url);
  else if (app) app.openLink(task.url);
  else window.open(task.url, '_blank', 'noopener');
}

/** One task: open the channel or page, then check (Telegram) or confirm (Instagram). */
function TaskRow({
  task,
  canDo,
  onChanged,
}: {
  task: UserTask;
  canDo: boolean;
  onChanged(id: string, status: TaskStatus, xpGranted: number): void;
}) {
  const t = useTranslations('tasks');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [note, setNote] = useState<Note | null>(
    task.status === 'pending' ? 'pending' : task.status === 'revoked' ? 'revoked' : null,
  );
  const [gained, setGained] = useState(0);
  const done = task.status === 'done';

  async function open() {
    openLink(task);
    setOpened(true);
    if (task.kind !== 'instagram' || !canDo) return;
    try {
      const r = await tasksApi.open(task.id);
      onChanged(task.id, r.status, 0);
    } catch {
      // the link is open anyway; "Done" asks again
    }
  }

  async function complete() {
    if (!canDo) {
      setNote('needTelegram');
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const r = await tasksApi.complete(task.id);
      onChanged(task.id, r.status, r.xpGranted);
      if (r.status === 'done') setGained(r.xpGranted);
      else if (r.checkFailed) setNote('checkFailed');
      else if (r.status === 'pending') setNote('pending');
      else setNote('notYet');
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'TASK_TOO_SOON' || e.code === 'TASK_NOT_OPENED')) {
        setNote('tooSoon');
      } else if (e instanceof ApiError && e.code === 'TELEGRAM_REQUIRED') setNote('needTelegram');
      else setNote('error');
    } finally {
      setBusy(false);
    }
  }

  const telegram = task.kind === 'telegram_channel';
  const showConfirm = telegram || opened || task.status === 'opened';
  return (
    <li className="task-row" data-status={task.status} data-testid={`task-${task.id}`}>
      <span className={telegram ? 'task-icon tg' : 'task-icon ig'} aria-hidden="true">
        {telegram ? <Send size={20} /> : <InstagramGlyph />}
      </span>
      <div className="task-main">
        <b className="task-title">{taskTitle(task.titles, locale)}</b>
        <span className="task-meta">
          {task.sponsor ? t('sponsor', { name: task.sponsor }) : t('davra')}
          {task.required && ` · ${t('required')}`}
        </span>
      </div>
      {done ? (
        <span className="task-xp done">
          <Check size={14} aria-hidden="true" /> {t('done')}
        </span>
      ) : (
        task.xp > 0 &&
        task.status !== 'revoked' && <span className="task-xp">{t('xp', { xp: task.xp })}</span>
      )}
      {!done && (
        <div className="task-actions">
          <button type="button" className="secondary" onClick={() => void open()}>
            {telegram ? t('join') : t('openPage')}
          </button>
          {showConfirm && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void complete()}
              data-testid="task-confirm"
            >
              {telegram ? t('check') : t('confirm')}
            </button>
          )}
        </div>
      )}
      {(gained > 0 || note) && (
        <p className={gained > 0 ? 'task-note success' : 'task-note'} role="status">
          {gained > 0 ? t('gained', { xp: gained }) : t(`notes.${note!}`)}
        </p>
      )}
    </li>
  );
}

/** Profile card with every running task (TZ 3: "homiy vazifalari" in the profile). */
export function TasksCard() {
  const t = useTranslations('tasks');
  const tr = useTranslations('rank');
  const { data } = useTasksQuery();
  const progress = useProgressQuery().data;
  if (!data || data.tasks.length === 0) return null;

  function changed(id: string, status: TaskStatus, xpGranted: number) {
    if (!data) return;
    const tasks = data.tasks.map((task) => (task.id === id ? { ...task, status } : task));
    const next: TasksList = {
      ...data,
      tasks,
      xpLeft: tasks
        .filter((x) => x.status === 'todo' || x.status === 'opened')
        .reduce((n, x) => n + x.xp, 0),
    };
    setQueryData(KEYS.tasks, next);
    // The level card shows the new XP in place (the old numbers stay until the answer arrives).
    if (xpGranted > 0) {
      void fetchQuery(KEYS.progress, () => api<Progress>('GET', '/progress')).catch(
        () => undefined,
      );
    }
  }

  return (
    <section className="card stack tasks-card" id="tasks" data-testid="tasks-card">
      <div className="tasks-head">
        <h2>{t('title')}</h2>
        {data.xpLeft > 0 && <span className="chip">{t('left', { xp: data.xpLeft })}</span>}
      </div>
      <p className="hint">{t('hint')}</p>
      {data.xpLeft > 0 && progress && (
        <p data-testid="tasks-effect">
          {progress.xp.rank.nextCode
            ? t('effect', {
                xp: data.xpLeft,
                rank: tr(progress.xp.rank.nextCode),
                left: Math.max(
                  0,
                  (progress.xp.rank.nextXp ?? 0) - progress.xp.xpTotal - data.xpLeft,
                ),
              })
            : t('effectTop', { xp: data.xpLeft })}
        </p>
      )}
      {/* The profile shows its own "Connect Telegram" button right under this card. */}
      {!data.telegramVerified && <p className="hint">{t('needTelegram')}</p>}
      <ul className="task-list">
        {data.tasks.map((task) => (
          <TaskRow key={task.id} task={task} canDo={data.telegramVerified} onChanged={changed} />
        ))}
      </ul>
      <p className="hint task-rules">{t('rules')}</p>
    </section>
  );
}

/** The Vazifalar screen: every running task, or a calm note when there are none yet. */
export function TasksView() {
  const t = useTranslations('tasks');
  const q = useTasksQuery();
  if (!q.settled) return <PageSkeleton />;
  if (!q.data || q.data.tasks.length === 0) {
    return (
      <section className="card stack tasks-card" data-testid="tasks-empty">
        <h2>{t('title')}</h2>
        <p className="hint">{t('empty')}</p>
      </section>
    );
  }
  return <TasksCard />;
}

/** A one-line pointer to the tasks (home, prizes); hidden when nothing is left to do. */
export function TasksTeaser({ prizes = false }: { prizes?: boolean }) {
  const t = useTranslations('tasks');
  const { data } = useTasksQuery();
  if (!data) return null;
  const open = data.tasks.filter((x) => x.status !== 'done');
  // Prize lists need every channel task (Instagram cannot be checked, so it never counts there).
  const channels = open.filter((x) => x.kind === 'telegram_channel');
  if (prizes ? channels.length === 0 : data.xpLeft <= 0) return null;
  return (
    <Link className="card tasks-teaser" href="/tasks" data-testid="tasks-teaser">
      <span className="task-icon tg" aria-hidden="true">
        <Send size={18} />
      </span>
      <span className="tasks-teaser-text">
        <b>{prizes ? t('prizesTitle') : t('teaserTitle', { count: open.length })}</b>
        <span className="hint">
          {prizes ? t('prizesHint') : t('teaserHint', { xp: data.xpLeft })}
        </span>
      </span>
    </Link>
  );
}
