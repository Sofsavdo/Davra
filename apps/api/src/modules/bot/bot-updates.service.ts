import { decodeStartParam, isPublicId } from '@davra/shared';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { type Context, InlineKeyboard } from 'grammy';
import type { InlineQueryResultArticle } from 'grammy/types';
import { PrismaService } from '../../prisma/prisma.service';
import { BroadcastEngineService } from '../broadcast/broadcast-engine.service';
import { GateService } from '../gate/gate.service';
import { AuthService } from '../auth/auth.service';
import { type TelegramUserData } from '../auth/telegram-auth';
import { GroupChallengesService } from '../group-challenges/group-challenges.service';
import { botImageUrl, miniAppLink, webAppUrl } from './bot-links';
import {
  type BotLocale,
  botLocale,
  botText,
  LANGUAGE_BUTTONS,
  localizedPath,
} from './bot.messages';
import { BotService } from './bot.service';

const INLINE_LIMIT = 10;

function telegramUser(from: NonNullable<Context['from']>): TelegramUserData {
  return {
    id: from.id,
    firstName: from.first_name,
    lastName: from.last_name,
    username: from.username,
    languageCode: from.language_code,
    isPremium: from.is_premium === true,
    // The user pressed Start in a private chat, so the bot may write to them.
    allowsWriteToPm: true,
  };
}

/**
 * Bot update handlers (TZ 3.3): `/start` with payload routing, inline mode, group membership.
 * Privacy mode stays on: in groups the bot only sees commands addressed to it.
 */
@Injectable()
export class BotUpdatesService implements OnModuleInit {
  private readonly logger = new Logger(BotUpdatesService.name);

  constructor(
    private readonly bots: BotService,
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly gate: GateService,
    private readonly broadcasts: BroadcastEngineService,
    private readonly challenges: GroupChallengesService,
  ) {}

  onModuleInit(): void {
    const bot = this.bots.bot;
    bot.command('start', (ctx) => this.onStart(ctx));
    bot.command('lang', (ctx) => this.onLangMenu(ctx));
    bot.command('challenge', (ctx) => this.onChallenge(ctx));
    bot.callbackQuery(/^lang:(uz|ru|en)$/, (ctx) => this.onLangChosen(ctx));
    bot.callbackQuery(/^ads:off:([0-9a-f-]{36})$/, (ctx) => this.onAdsOff(ctx));
    bot.on('inline_query', (ctx) => this.onInlineQuery(ctx));
    bot.on('my_chat_member', (ctx) => this.onMyChatMember(ctx));
    bot.on('chat_join_request', (ctx) => this.onJoinRequest(ctx));
  }

  private async localeFor(telegramId: number, fallback?: string): Promise<BotLocale> {
    const identity = await this.prisma.telegramIdentity.findUnique({
      where: { telegramId: BigInt(telegramId) },
      select: { user: { select: { lang: true } } },
    });
    // Telegram's own language_code is not trusted for the choice: many Uzbek users run Russian phones.
    void fallback;
    return botLocale(identity?.user.lang);
  }

  async onStart(ctx: Context): Promise<void> {
    if (!ctx.from || !ctx.chat) return;
    const locale = await this.localeFor(ctx.from.id, ctx.from.language_code);
    const links = this.bots.links;

    if (ctx.chat.type !== 'private') {
      await ctx.reply(botText(locale, 'groupHello'), {
        reply_markup: new InlineKeyboard().url(botText(locale, 'openApp'), miniAppLink(links)),
      });
      return;
    }

    // Pressing Start (again) makes the user reachable, also after an earlier block (TZ 3.3).
    await this.prisma.telegramIdentity.updateMany({
      where: { telegramId: BigInt(ctx.from.id) },
      data: { botStartedAt: new Date(), botBlockedAt: null },
    });

    const payload = typeof ctx.match === 'string' ? ctx.match.trim() : '';
    if (payload.startsWith('link_')) {
      const ok = await this.auth.confirmLink(payload.slice(5), telegramUser(ctx.from));
      await ctx.reply(botText(locale, ok ? 'linkConfirmed' : 'linkInvalid'));
      return;
    }
    if (payload === 'create') {
      await ctx.reply(botText(locale, 'createQuiz'), {
        reply_markup: new InlineKeyboard().webApp(
          botText(locale, 'createQuiz'),
          webAppUrl(links, localizedPath(locale, '/create')),
        ),
      });
      return;
    }

    const share = decodeStartParam(payload);
    if (share?.kind === 'quiz') {
      const quiz = await this.prisma.quiz.findUnique({
        where: { publicId: share.objectId },
        select: { status: true, author: { select: { displayName: true } } },
      });
      if (quiz?.status === 'published') {
        const url = webAppUrl(links, localizedPath(locale, `/q/${share.objectId}`), {
          ref: share.refUserId,
          src: share.src ?? 'telegram',
        });
        await ctx.reply(botText(locale, 'quizInvite', { name: quiz.author.displayName }), {
          reply_markup: new InlineKeyboard().webApp(botText(locale, 'openQuiz'), url),
        });
        return;
      }
    } else if (share?.kind === 'duel') {
      const url = webAppUrl(links, localizedPath(locale, `/d/${share.objectId}`), {
        ref: share.refUserId,
        src: share.src ?? 'telegram',
      });
      await ctx.reply(botText(locale, 'openDuel'), {
        reply_markup: new InlineKeyboard().webApp(botText(locale, 'openDuel'), url),
      });
      return;
    } else if (share?.kind === 'group_challenge') {
      const url = webAppUrl(links, localizedPath(locale, `/g/${share.objectId}`), {
        ref: share.refUserId,
        src: share.src ?? 'group',
      });
      await ctx.reply(botText(locale, 'openGroupChallenge'), {
        reply_markup: new InlineKeyboard().webApp(botText(locale, 'openGroupChallenge'), url),
      });
      return;
    } else if (share?.kind === 'letter_box') {
      // A web_app button opens the box with ref/src, like a quiz link (no Mini App short name needed).
      const url = webAppUrl(links, localizedPath(locale, `/l/${share.objectId}`), {
        ref: share.refUserId,
        src: share.src ?? 'telegram',
      });
      await ctx.reply(botText(locale, 'openApp'), {
        reply_markup: new InlineKeyboard().webApp(botText(locale, 'openApp'), url),
      });
      return;
    } else if (share?.kind === 'prize') {
      // A prize link opens the prizes screen in the Mini App. (A `?start=` URL button would only
      // lead back to this same chat message, so the button must be a web_app one.)
      const url = webAppUrl(links, localizedPath(locale, '/prizes'), {
        ref: share.refUserId,
        src: share.src ?? 'telegram',
      });
      await ctx.reply(botText(locale, 'openApp'), {
        reply_markup: new InlineKeyboard().webApp(botText(locale, 'openApp'), url),
      });
      return;
    }

    const text = botText(locale, 'welcome', { name: ctx.from.first_name });
    const reply_markup = this.welcomeKeyboard(locale);
    const photo = botImageUrl(links, 'welcome', locale);
    if (photo) {
      try {
        await ctx.replyWithPhoto(photo, { caption: text, reply_markup });
        return;
      } catch (error) {
        // A picture that cannot be fetched must never stop the first message.
        this.logger.warn(`welcome photo failed: ${String(error)}`);
      }
    }
    await ctx.reply(text, { reply_markup });
  }

  private welcomeKeyboard(locale: BotLocale): InlineKeyboard {
    const kb = new InlineKeyboard().webApp(
      botText(locale, 'openApp'),
      webAppUrl(this.bots.links, localizedPath(locale, '/')),
    );
    kb.row();
    // One tidy row of three short buttons; the current language is ticked.
    for (const { locale: code, short } of LANGUAGE_BUTTONS) {
      kb.text(code === locale ? `✅ ${short}` : short, `lang:${code}`);
    }
    return kb;
  }

  /** A request to join a closed sponsor channel counts as passing its gate (TZ 5.1). */
  async onJoinRequest(ctx: Context): Promise<void> {
    const request = ctx.chatJoinRequest;
    const username = request?.chat.username;
    if (!request || !username) return;
    await this.gate.recordJoinRequest(username, request.from.id);
  }

  /** "Turn off ads" under a broadcast message (TZ 5.2): opts the user out and confirms. */
  async onAdsOff(ctx: Context): Promise<void> {
    const id = ctx.match?.[1];
    if (!ctx.from || !id) return;
    const lang = await this.broadcasts.optOut(id, ctx.from.id);
    await ctx.answerCallbackQuery();
    if (lang) await ctx.reply(botText(botLocale(lang), 'adsOptedOut'));
  }

  /** `/challenge [blitz|words] [hours]` in a group (TZ 4.5): the bot posts one challenge card. */
  async onChallenge(ctx: Context): Promise<void> {
    const chat = ctx.chat;
    if (!chat || !ctx.from) return;
    const locale = await this.localeFor(ctx.from.id, ctx.from.language_code);
    if (chat.type !== 'group' && chat.type !== 'supergroup') {
      await ctx.reply(botText(locale, 'groupChallengeOnlyGroups'));
      return;
    }
    const outcome = await this.challenges.startFromChat({
      chatId: chat.id,
      chatTitle: chat.title ?? null,
      telegramId: ctx.from.id,
      languageCode: ctx.from.language_code,
      args: typeof ctx.match === 'string' ? ctx.match : '',
    });
    if (outcome.ok) return; // the card itself is the answer
    const key = {
      usage: 'groupChallengeUsage',
      need_app: 'groupChallengeNeedApp',
      busy: 'groupChallengeBusy',
      failed: 'groupChallengeFailed',
    } as const;
    await ctx.reply(botText(locale, key[outcome.reason]), {
      ...(outcome.reason === 'need_app'
        ? {
            reply_markup: new InlineKeyboard().url(
              botText(locale, 'openApp'),
              miniAppLink(this.bots.links),
            ),
          }
        : {}),
    });
  }

  async onLangMenu(ctx: Context): Promise<void> {
    if (!ctx.from) return;
    const locale = await this.localeFor(ctx.from.id);
    const kb = new InlineKeyboard();
    // One language per row, full names, the current one ticked.
    for (const { locale: code, label } of LANGUAGE_BUTTONS) {
      kb.text(code === locale ? `✅ ${label}` : label, `lang:${code}`).row();
    }
    await ctx.reply(botText(locale, 'chooseLanguage'), { reply_markup: kb });
  }

  /** Saves the choice for signed-up users; the reply and the app button switch language at once. */
  async onLangChosen(ctx: Context): Promise<void> {
    const code = ctx.match?.[1] as BotLocale | undefined;
    if (!ctx.from || !code) return;
    await this.prisma.user.updateMany({
      where: { telegramIdentity: { telegramId: BigInt(ctx.from.id) } },
      data: { lang: code },
    });
    await ctx.answerCallbackQuery();
    await ctx.reply(botText(code, 'languageChanged'), {
      reply_markup: this.welcomeKeyboard(code),
    });
  }

  /**
   * Inline mode (TZ 3.3): `@bot` in any chat offers the sender's own tests; a test's public id as the
   * query shares that test. Links carry the sender as `ref` and `telegram` as `src`.
   */
  async onInlineQuery(ctx: Context): Promise<void> {
    const query = ctx.inlineQuery;
    if (!query) return;
    const locale = await this.localeFor(query.from.id, query.from.language_code);
    const identity = await this.prisma.telegramIdentity.findUnique({
      where: { telegramId: BigInt(query.from.id) },
      select: { user: { select: { id: true, publicId: true, status: true } } },
    });
    const sender = identity?.user.status === 'active' ? identity.user : null;
    const text = query.query.trim();

    const quizzes = await this.prisma.quiz.findMany({
      where: isPublicId(text)
        ? { publicId: text, status: 'published' }
        : sender
          ? { authorId: sender.id, status: 'published' }
          : { id: { in: [] } },
      orderBy: { publishedAt: 'desc' },
      take: INLINE_LIMIT,
      select: { publicId: true, questionCount: true, author: { select: { displayName: true } } },
    });

    const results: InlineQueryResultArticle[] = quizzes.map((quiz) => ({
      type: 'article',
      id: quiz.publicId,
      title: botText(locale, 'inlineQuizTitle'),
      description: botText(locale, 'inlineQuizDescription', { count: quiz.questionCount }),
      input_message_content: {
        message_text: botText(locale, 'quizInvite', { name: quiz.author.displayName }),
      },
      reply_markup: new InlineKeyboard().url(
        botText(locale, 'openQuiz'),
        miniAppLink(this.bots.links, {
          kind: 'quiz',
          objectId: quiz.publicId,
          refUserId: sender?.publicId,
          src: 'telegram',
        }),
      ),
    }));

    await ctx.answerInlineQuery(results, {
      cache_time: 10,
      is_personal: true,
      button: { text: botText(locale, 'inlineCreate'), start_parameter: 'create' },
    });
  }

  /** Tracks groups/channels (TZ 3.3) and private-chat blocks (403 → "bot unreachable"). */
  async onMyChatMember(ctx: Context): Promise<void> {
    const update = ctx.myChatMember;
    if (!update) return;
    const status = update.new_chat_member.status;
    const chat = update.chat;

    if (chat.type === 'private') {
      const blocked = status === 'kicked';
      await this.prisma.telegramIdentity.updateMany({
        where: { telegramId: BigInt(chat.id) },
        data: blocked
          ? { botBlockedAt: new Date() }
          : { botStartedAt: new Date(), botBlockedAt: null },
      });
      return;
    }

    const mapped =
      status === 'creator' || status === 'administrator'
        ? 'administrator'
        : status === 'member' || status === 'restricted'
          ? 'member'
          : status === 'kicked'
            ? 'kicked'
            : 'left';
    const title = 'title' in chat ? chat.title : null;
    await this.prisma.botChat.upsert({
      where: { chatId: BigInt(chat.id) },
      create: {
        chatId: BigInt(chat.id),
        type: chat.type,
        title,
        status: mapped,
        addedBy: BigInt(update.from.id),
      },
      update: { type: chat.type, title, status: mapped, addedBy: BigInt(update.from.id) },
    });
    this.logger.log(`chat ${chat.id} (${chat.type}) → ${mapped}`);
  }
}
