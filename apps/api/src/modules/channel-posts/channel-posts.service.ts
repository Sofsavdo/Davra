import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { GrammyError, InlineKeyboard } from 'grammy';
import { PrismaService } from '../../prisma/prisma.service';
import { botLocale, botText } from '../bot/bot.messages';
import { miniAppLink } from '../bot/bot-links';
import { BotService } from '../bot/bot.service';
import { SettingsService } from '../settings/settings.service';
import {
  contentHash,
  editDue,
  parseChannel,
  POST_LIFETIME_MS,
  renderPost,
  TOP_SHOWN,
} from './channel-post-rules';

const BATCH = 20;

export interface ChannelPostView {
  id: string;
  quizPublicId: string;
  channelName: string;
  channelTitle: string | null;
  status: string;
  lastError: string | null;
  createdAt: string;
}

type Row = {
  id: string;
  quiz: { publicId: string };
  channelName: string;
  channelTitle: string | null;
  status: string;
  lastError: string | null;
  createdAt: Date;
};

/**
 * "Post to my channel" (TZ 2.1): the bot, an admin of the author's channel, posts the quiz and
 * keeps the post up to date with the number of friends and the top three. Only a Telegram-verified
 * author who really administers the channel can start one, and the bot needs the right to post and edit.
 */
@Injectable()
export class ChannelPostsService {
  private readonly logger = new Logger(ChannelPostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    private readonly settings: SettingsService,
  ) {}

  async create(
    userId: string,
    channelInput: string,
    quizPublicId: string,
  ): Promise<ChannelPostView> {
    const channel = parseChannel(channelInput);
    if (!channel) {
      throw new BadRequestException({
        code: 'CHANNEL_INVALID',
        message: 'Enter a public channel such as @name',
      });
    }
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        publicId: true,
        displayName: true,
        telegramIdentity: { select: { telegramId: true } },
      },
    });
    const telegramId = user.telegramIdentity?.telegramId;
    if (!telegramId) {
      throw new ForbiddenException({
        code: 'TELEGRAM_REQUIRED',
        message: 'Sign in with Telegram first',
      });
    }
    const quiz = await this.prisma.quiz.findUnique({ where: { publicId: quizPublicId } });
    if (!quiz || quiz.authorId !== userId || quiz.status !== 'published') {
      throw new NotFoundException({ code: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
    }

    const max = await this.settings.get('channel_posts.max_active_per_user');
    const active = await this.prisma.channelPost.count({ where: { userId, status: 'active' } });
    if (active >= max) {
      throw new ConflictException({
        code: 'CHANNEL_POST_LIMIT',
        message: 'Too many live posts',
        details: { max },
      });
    }

    const api = this.bots.bot.api;
    let chat;
    try {
      chat = await api.getChat(channel);
    } catch {
      throw new BadRequestException({ code: 'CHANNEL_NOT_FOUND', message: 'Channel not found' });
    }
    if (chat.type !== 'channel') {
      throw new BadRequestException({ code: 'NOT_A_CHANNEL', message: 'This is not a channel' });
    }
    const botMember = await api.getChatMember(chat.id, this.bots.bot.botInfo.id).catch(() => null);
    if (
      !botMember ||
      botMember.status !== 'administrator' ||
      !botMember.can_post_messages ||
      !botMember.can_edit_messages
    ) {
      throw new BadRequestException({
        code: 'BOT_NOT_ADMIN',
        message: 'Make the bot an admin that can post and edit messages',
      });
    }
    const person = await api.getChatMember(chat.id, Number(telegramId)).catch(() => null);
    if (!person || (person.status !== 'creator' && person.status !== 'administrator')) {
      throw new ForbiddenException({
        code: 'NOT_CHANNEL_ADMIN',
        message: 'You must be an admin of this channel',
      });
    }
    const dup = await this.prisma.channelPost.findUnique({
      where: { chatId_quizId: { chatId: BigInt(chat.id), quizId: quiz.id } },
    });
    if (dup && dup.status === 'active') {
      throw new ConflictException({
        code: 'ALREADY_POSTED',
        message: 'This quiz is already posted there',
      });
    }

    const locale = botLocale(quiz.lang);
    const text = renderPost(
      locale,
      await this.state(quiz.id, user.displayName, quiz.questionCount),
    );
    const link = miniAppLink(this.bots.links, {
      kind: 'quiz',
      objectId: quiz.publicId,
      refUserId: user.publicId,
      src: 'channel',
    });
    let sent;
    try {
      sent = await api.sendMessage(chat.id, text, {
        reply_markup: new InlineKeyboard().url(botText(locale, 'channelPostButton'), link),
        link_preview_options: { is_disabled: true },
      });
    } catch (error) {
      this.logger.warn(`post to ${channel} failed: ${String(error)}`);
      throw new BadRequestException({ code: 'POST_FAILED', message: 'Telegram refused the post' });
    }
    const data = {
      userId,
      quizId: quiz.id,
      chatId: BigInt(chat.id),
      channelName: channel,
      channelTitle: chat.title ?? null,
      messageId: sent.message_id,
      lang: quiz.lang,
      status: 'active',
      contentHash: contentHash(text),
      lastEditedAt: new Date(),
      lastCheckedAt: new Date(),
      lastError: null,
    };
    const row = dup
      ? await this.prisma.channelPost.update({
          where: { id: dup.id },
          data,
          include: { quiz: { select: { publicId: true } } },
        })
      : await this.prisma.channelPost.create({
          data,
          include: { quiz: { select: { publicId: true } } },
        });
    return view(row);
  }

  async list(userId: string): Promise<ChannelPostView[]> {
    const rows = await this.prisma.channelPost.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { quiz: { select: { publicId: true } } },
    });
    return rows.map(view);
  }

  /** Stops updating; the message in the channel stays as it is (the author may delete it there). */
  async stop(userId: string, id: string): Promise<ChannelPostView> {
    const post = await this.prisma.channelPost.findUnique({ where: { id } });
    if (!post || post.userId !== userId) {
      throw new NotFoundException({ code: 'POST_NOT_FOUND', message: 'Post not found' });
    }
    const row = await this.prisma.channelPost.update({
      where: { id },
      data: { status: 'stopped' },
      include: { quiz: { select: { publicId: true } } },
    });
    return view(row);
  }

  /**
   * Worker tick: edits live posts whose numbers changed. At most one edit per post per 30 s,
   * a bounded batch per run, and a 429 ends the run so `retry_after` is respected (TZ 9.2).
   */
  async refresh(now = new Date()): Promise<{ edited: number; stopped: number }> {
    let edited = 0;
    let stopped = 0;
    await this.prisma.channelPost.updateMany({
      where: { status: 'active', createdAt: { lt: new Date(now.getTime() - POST_LIFETIME_MS) } },
      data: { status: 'stopped' },
    });
    const due = await this.prisma.channelPost.findMany({
      where: { status: 'active' },
      orderBy: [{ lastCheckedAt: { sort: 'asc', nulls: 'first' } }],
      take: BATCH,
      include: { quiz: { include: { author: { select: { displayName: true, publicId: true } } } } },
    });
    for (const post of due) {
      const { quiz } = post;
      const locale = botLocale(post.lang);
      const text = renderPost(
        locale,
        await this.state(quiz.id, quiz.author.displayName, quiz.questionCount),
      );
      const hash = contentHash(text);
      if (!editDue(hash, post.contentHash, post.lastEditedAt, now)) {
        await this.prisma.channelPost.update({
          where: { id: post.id },
          data: { lastCheckedAt: now },
        });
        continue;
      }
      try {
        const link = miniAppLink(this.bots.links, {
          kind: 'quiz',
          objectId: quiz.publicId,
          refUserId: quiz.author.publicId,
          src: 'channel',
        });
        await this.bots.bot.api.editMessageText(Number(post.chatId), post.messageId, text, {
          reply_markup: new InlineKeyboard().url(botText(locale, 'channelPostButton'), link),
          link_preview_options: { is_disabled: true },
        });
        await this.prisma.channelPost.update({
          where: { id: post.id },
          data: { contentHash: hash, lastEditedAt: now, lastCheckedAt: now, lastError: null },
        });
        edited++;
      } catch (error) {
        if (error instanceof GrammyError && error.error_code === 429) break;
        const description = error instanceof GrammyError ? error.description : String(error);
        if (/message is not modified/i.test(description)) {
          await this.prisma.channelPost.update({
            where: { id: post.id },
            data: { contentHash: hash, lastCheckedAt: now },
          });
          continue;
        }
        // Bot removed, message deleted or chat gone: stop trying and tell the author in the list.
        this.logger.warn(`edit of post ${post.id} failed: ${description}`);
        await this.prisma.channelPost.update({
          where: { id: post.id },
          data: { status: 'broken', lastCheckedAt: now, lastError: description.slice(0, 255) },
        });
        stopped++;
      }
    }
    return { edited, stopped };
  }

  private async state(quizId: string, authorName: string, questionCount: number) {
    const [friends, rows] = await Promise.all([
      this.prisma.quizAnswer.count({ where: { quizId } }),
      this.prisma.quizAnswer.findMany({
        where: { quizId },
        orderBy: [{ score: 'desc' }, { createdAt: 'asc' }],
        take: TOP_SHOWN,
        select: { score: true, user: { select: { displayName: true } } },
      }),
    ]);
    return {
      authorName,
      friends,
      questionCount,
      top: rows.map((r) => ({ name: r.user.displayName, score: r.score })),
    };
  }
}

function view(row: Row): ChannelPostView {
  return {
    id: row.id,
    quizPublicId: row.quiz.publicId,
    channelName: row.channelName,
    channelTitle: row.channelTitle,
    status: row.status,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
  };
}
