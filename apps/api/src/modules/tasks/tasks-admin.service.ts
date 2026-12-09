import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GrammyError } from 'grammy';
import { type TaskKind } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BotService } from '../bot/bot.service';
import { MAX_GATE_CHANNELS, normalizeChannel, TasksService } from './tasks.service';

export const CHANNEL_RE = /^(@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{5,16})$/;
const TELEGRAM_URL_RE = /^https:\/\/t\.me\/[A-Za-z0-9_+/-]{2,120}$/;
const INSTAGRAM_URL_RE = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._/-]+\/?$/;
const LANGS = ['uz', 'ru', 'en'] as const;

export interface TaskInput {
  kind: TaskKind;
  sponsorId?: string | null;
  campaignId?: string | null;
  channel?: string | null;
  url?: string | null;
  titles: Record<string, string>;
  xp: number;
  required: boolean;
  active: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  maxCompletions?: number | null;
  sort?: number;
}

const bad = (code: string, message: string) => new BadRequestException({ code, message });

/** Admin side of tasks (TZ 8.2 "Kanal gate", 5.1): create, edit, switch off, check the bot. */
@Injectable()
export class TasksAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
    private readonly bots: BotService,
  ) {}

  async list() {
    const rows = await this.prisma.sponsorTask.findMany({
      orderBy: [{ active: 'desc' }, { required: 'desc' }, { sort: 'asc' }, { createdAt: 'asc' }],
      include: {
        sponsor: { select: { name: true } },
        campaign: { select: { name: true, status: true } },
      },
    });
    const stats = await this.tasks.stats(rows.map((r) => r.id));
    const running = new Set((await this.tasks.active()).map((t) => t.id));
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      sponsorId: r.sponsorId,
      sponsorName: r.sponsor?.name ?? null,
      campaignId: r.campaignId,
      campaignName: r.campaign?.name ?? null,
      channel: r.channel,
      url: r.url,
      titles: r.titles,
      xp: r.xp,
      required: r.required,
      active: r.active,
      running: running.has(r.id),
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      maxCompletions: r.maxCompletions,
      sort: r.sort,
      createdAt: r.createdAt,
      stats: stats.get(r.id) ?? null,
    }));
  }

  /** Sponsors and their campaigns for the form's pickers (names only). */
  async options() {
    const [sponsors, campaigns] = await Promise.all([
      this.prisma.sponsor.findMany({
        where: { status: 'approved' },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: 500,
      }),
      this.prisma.campaign.findMany({
        where: { status: { in: ['approved', 'active', 'paused'] } },
        select: { id: true, name: true, sponsorId: true, status: true, format: true },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
    ]);
    return { sponsors, campaigns };
  }

  /** Checks the input and fills in the defaults (a public channel's link). */
  private async clean(input: TaskInput, id?: string) {
    const sponsorId = input.sponsorId || null;
    const campaignId = input.campaignId || null;
    const titles: Record<string, string> = {};
    for (const lang of LANGS) {
      const text = (input.titles?.[lang] ?? '').trim();
      if (text.length > 120) throw bad('TASK_TITLE', 'A title is at most 120 characters');
      if (text) titles[lang] = text;
    }
    if (!titles.uz) throw bad('TASK_TITLE', 'The Uzbek title is required');

    let channel: string | null = null;
    let url = (input.url ?? '').trim();
    if (input.kind === 'telegram_channel') {
      channel = (input.channel ?? '').trim();
      if (!CHANNEL_RE.test(channel)) throw bad('TASK_CHANNEL', 'Use @username or a -100… id');
      channel = normalizeChannel(channel);
      if (!url && channel.startsWith('@')) url = `https://t.me/${channel.slice(1)}`;
      if (!TELEGRAM_URL_RE.test(url)) throw bad('TASK_URL', 'Use a https://t.me/… link');
    } else {
      if (!INSTAGRAM_URL_RE.test(url)) throw bad('TASK_URL', 'Use a https://instagram.com/… link');
      if (input.required) throw bad('TASK_REQUIRED', 'Only a Telegram channel can be mandatory');
    }
    if (input.required && sponsorId) {
      throw bad('TASK_REQUIRED', 'Only the platform channel can be mandatory');
    }
    if (sponsorId) {
      const sponsor = await this.prisma.sponsor.findUnique({ where: { id: sponsorId } });
      if (!sponsor) throw bad('SPONSOR_NOT_FOUND', 'No such sponsor');
    }
    if (campaignId) {
      const campaign = await this.prisma.campaign.findUnique({ where: { id: campaignId } });
      if (!campaign || campaign.sponsorId !== sponsorId) {
        throw bad('TASK_CAMPAIGN', 'The campaign must belong to the chosen sponsor');
      }
    }
    const startsAt = input.startsAt ? new Date(input.startsAt) : null;
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    if (startsAt && endsAt && endsAt <= startsAt)
      throw bad('TASK_DATES', 'The end is before the start');
    if (input.required && input.active) {
      const others = await this.prisma.sponsorTask.count({
        where: { required: true, active: true, ...(id ? { id: { not: id } } : {}) },
      });
      if (others >= MAX_GATE_CHANNELS) {
        throw bad('TASK_REQUIRED_LIMIT', `At most ${MAX_GATE_CHANNELS} mandatory channels`);
      }
    }
    return {
      kind: input.kind,
      sponsorId,
      campaignId,
      channel,
      url,
      titles,
      xp: input.xp,
      required: input.required,
      active: input.active,
      startsAt,
      endsAt,
      maxCompletions: input.maxCompletions || null,
      sort: input.sort ?? 0,
    };
  }

  async create(input: TaskInput) {
    const data = await this.clean(input);
    const row = await this.prisma.sponsorTask.create({ data });
    this.tasks.invalidate();
    return row;
  }

  async update(id: string, input: TaskInput) {
    const current = await this.prisma.sponsorTask.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'No such task' });
    const data = await this.clean(input, id);
    if (data.kind !== current.kind || data.channel !== current.channel) {
      const done = await this.prisma.taskCompletion.count({ where: { taskId: id } });
      // People already did this task: a new channel would make their record a lie. Make a new task.
      if (done > 0) {
        throw new ConflictException({
          code: 'TASK_IN_USE',
          message: 'People already did this task; create a new one for another channel',
        });
      }
    }
    const row = await this.prisma.sponsorTask.update({ where: { id }, data });
    this.tasks.invalidate();
    return row;
  }

  /** Only a task nobody touched can be deleted; otherwise switch it off. */
  async remove(id: string) {
    const done = await this.prisma.taskCompletion.count({ where: { taskId: id } });
    if (done > 0) {
      throw new ConflictException({ code: 'TASK_IN_USE', message: 'Switch it off instead' });
    }
    await this.prisma.sponsorTask.delete({ where: { id } }).catch(() => {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'No such task' });
    });
    this.tasks.invalidate();
  }

  /**
   * Can the bot check this channel? It must be an administrator there (TZ 3.3), otherwise every check
   * fails and the gate lets everyone through.
   */
  async botCheck(channel: string): Promise<{
    ok: boolean;
    title: string | null;
    status: string | null;
    error: string | null;
  }> {
    if (!CHANNEL_RE.test(channel)) throw bad('TASK_CHANNEL', 'Use @username or a -100… id');
    try {
      const me = await this.bots.bot.api.getMe();
      const [chat, member] = await Promise.all([
        this.bots.bot.api.getChat(channel),
        this.bots.bot.api.getChatMember(channel, me.id),
      ]);
      const title = 'title' in chat ? (chat.title ?? null) : null;
      const ok = member.status === 'administrator' || member.status === 'creator';
      return { ok, title, status: member.status, error: null };
    } catch (error) {
      const description = error instanceof GrammyError ? error.description : String(error);
      return { ok: false, title: null, status: null, error: description.slice(0, 200) };
    }
  }
}
