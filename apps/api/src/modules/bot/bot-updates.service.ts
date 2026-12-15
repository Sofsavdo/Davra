import { decodeStartParam, isPublicId, sharePath } from '@davra/shared';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { type Context, InlineKeyboard } from 'grammy';
import type { InlineQueryResultArticle } from 'grammy/types';
import { PrismaService } from '../../prisma/prisma.service';
import { BroadcastEngineService } from '../broadcast/broadcast-engine.service';
import { GateService } from '../gate/gate.service';
import { AuthService } from '../auth/auth.service';
import { type TelegramUserData } from '../auth/telegram-auth';
import { AnalyticsService } from '../analytics/analytics.service';
import { GroupChallengesService } from '../group-challenges/group-challenges.service';
import { GroupDailyService } from '../group-play/group-daily.service';
import {
  type QuizAnswer,
  type QuizStart,
  GroupQuizService,
} from '../group-play/group-quiz.service';
import { GroupRewardsService } from '../group-play/group-rewards.service';
import { BASHORAT_LAST_DAY, bashoratText, pickBashorat, shortName, tashkentDay } from './bashorat';
import { BashoratService } from './bashorat.service';
import { addToGroupLink, botImageUrl, miniAppLink, webAppUrl } from './bot-links';
import {
  type BotLocale,
  type BotMessageKey,
  botLocale,
  botText,
  LANGUAGE_BUTTONS,
  localizedPath,
} from './bot.messages';
import { BotService } from './bot.service';

const INLINE_LIMIT = 10;

const QUIZ_ANSWER_MESSAGES = {
  accepted: 'quizAccepted',
  again: 'quizAlreadyAnswered',
  late: 'quizTooLate',
} as const satisfies Record<QuizAnswer, BotMessageKey>;

function quizStartMessage(result: Exclude<QuizStart, 'started'>): BotMessageKey {
  if (result === 'running') return 'quizRunning';
  if (result === 'limit') return 'quizLimit';
  return 'quizUnavailable';
}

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
    private readonly bashorat: BashoratService,
    private readonly analytics: AnalyticsService,
    private readonly quiz: GroupQuizService,
    private readonly daily: GroupDailyService,
    private readonly rewards: GroupRewardsService,
  ) {}

  onModuleInit(): void {
    const bot = this.bots.bot;
    bot.command('start', (ctx) => this.onStart(ctx));
    bot.command('lang', (ctx) => this.onLangMenu(ctx));
    bot.command('challenge', (ctx) => this.onChallenge(ctx));
    bot.command('bashorat', (ctx) => this.onBashorat(ctx));
    bot.callbackQuery('bs:get', (ctx) => this.onBashoratButton(ctx));
    bot.command('viktorina', (ctx) => this.onQuiz(ctx));
    bot.callbackQuery('gq:start', (ctx) => this.onQuizButton(ctx));
    bot.callbackQuery(/^gq:a:([0-9a-z]{8}):(\d{1,2}):([0-3])$/, (ctx) => this.onQuizAnswer(ctx));
    bot.callbackQuery(/^gd:(off|on)$/, (ctx) => this.onDailyToggle(ctx));
    bot.callbackQuery(/^lang:(uz|ru|en)$/, (ctx) => this.onLangChosen(ctx));
    bot.callbackQuery('gc:start', async (ctx) => {
      await ctx.answerCallbackQuery();
      await this.onChallenge(ctx, '');
    });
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
      const arg = typeof ctx.match === 'string' ? ctx.match.trim() : '';
      // "Add to group" links (`?startgroup=challenge`) arrive as `/start challenge`: start one at once.
      if (arg === 'challenge' && (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup')) {
        await this.onChallenge(ctx, '');
        return;
      }
      // `?startgroup=bashorat`: the person who added the bot gets the first prediction at once.
      if (arg === 'bashorat') {
        await this.onBashorat(ctx);
        return;
      }
      if (arg === 'quiz') {
        await this.onQuiz(ctx);
        return;
      }
      await ctx.reply(botText(locale, 'groupAdded'), { reply_markup: this.groupKeyboard(locale) });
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
    if (payload === 'bashorat') {
      await this.onBashorat(ctx);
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
    if (share) {
      // Same screen as the Mini App's `startapp` route; a web_app button keeps `ref` and `src`.
      const url = webAppUrl(links, localizedPath(locale, sharePath(share)), {
        ref: share.refUserId,
        src: share.src ?? (share.kind === 'group_challenge' ? 'group' : 'telegram'),
      });
      let text = botText(locale, 'openApp');
      let button = botText(locale, 'openApp');
      if (share.kind === 'quiz') {
        const quiz = await this.prisma.quiz.findUnique({
          where: { publicId: share.objectId },
          select: { status: true, author: { select: { displayName: true } } },
        });
        if (quiz?.status === 'published') {
          text = botText(locale, 'quizInvite', { name: quiz.author.displayName });
          button = botText(locale, 'openQuiz');
        } else {
          text = '';
        }
      } else if (share.kind === 'duel') {
        text = button = botText(locale, 'openDuel');
      } else if (share.kind === 'group_challenge') {
        text = button = botText(locale, 'openGroupChallenge');
      }
      if (text) {
        await ctx.reply(text, { reply_markup: new InlineKeyboard().webApp(button, url) });
        return;
      }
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

  /** Group buttons: a prediction, a challenge right here, or the app (URL buttons only in groups). */
  private groupKeyboard(locale: BotLocale): InlineKeyboard {
    return new InlineKeyboard()
      .text(botText(locale, 'quizButton'), 'gq:start')
      .row()
      .text(botText(locale, 'bashoratButton'), 'bs:get')
      .row()
      .text(botText(locale, 'startChallenge'), 'gc:start')
      .row()
      .url(botText(locale, 'openApp'), miniAppLink(this.bots.links));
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
  async onChallenge(ctx: Context, argsOverride?: string): Promise<void> {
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
      args: argsOverride ?? (typeof ctx.match === 'string' ? ctx.match : ''),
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

  /**
   * `/bashorat` (owner request 2026-12-15, Q119): one playful 2027 prediction per person per chat per
   * day, posted in the chat so everyone sees it and can press "Predict mine too". Quiet when the group
   * has used its message budget for the minute.
   */
  async onBashorat(ctx: Context): Promise<void> {
    const chat = ctx.chat;
    const from = ctx.from;
    if (!chat || !from) return;
    const locale = await this.localeFor(from.id);
    const now = new Date();
    const day = tashkentDay(now);
    const isGroup = chat.type === 'group' || chat.type === 'supergroup';
    if (day > BASHORAT_LAST_DAY) {
      if (await this.bashorat.allowPost(chat.id, now.getTime())) {
        await ctx.reply(botText(locale, 'bashoratEnded'), {
          reply_markup: new InlineKeyboard().url(
            botText(locale, 'openApp'),
            miniAppLink(this.bots.links),
          ),
        });
      }
      return;
    }
    const name = shortName(from.first_name);
    const claim = await this.bashorat.claim(chat.id, from.id, day, now.getTime());
    if (claim === 'busy') return;
    if (claim === 'seen') {
      if (await this.bashorat.allowPost(chat.id, now.getTime())) {
        await ctx.reply(botText(locale, 'bashoratAlready', { name }));
      }
      return;
    }
    await this.postBashorat(ctx, locale, name, from.id, day, isGroup);
  }

  /** "Predict mine too" under a prediction: posts the presser's own, or tells them privately why not. */
  async onBashoratButton(ctx: Context): Promise<void> {
    const chat = ctx.chat;
    const from = ctx.from;
    if (!chat || !from) {
      await ctx.answerCallbackQuery();
      return;
    }
    const locale = await this.localeFor(from.id);
    const now = new Date();
    const day = tashkentDay(now);
    if (day > BASHORAT_LAST_DAY) {
      await ctx.answerCallbackQuery({ text: botText(locale, 'bashoratEnded'), show_alert: true });
      return;
    }
    const name = shortName(from.first_name);
    const claim = await this.bashorat.claim(chat.id, from.id, day, now.getTime());
    if (claim !== 'post') {
      const key = claim === 'seen' ? 'bashoratAlready' : 'bashoratBusy';
      await ctx.answerCallbackQuery({ text: botText(locale, key, { name }), show_alert: true });
      return;
    }
    await ctx.answerCallbackQuery();
    const isGroup = chat.type === 'group' || chat.type === 'supergroup';
    await this.postBashorat(ctx, locale, name, from.id, day, isGroup);
  }

  private async postBashorat(
    ctx: Context,
    locale: BotLocale,
    name: string,
    telegramId: number,
    day: string,
    isGroup: boolean,
  ): Promise<void> {
    const links = this.bots.links;
    const keyboard = isGroup
      ? new InlineKeyboard()
          .text(botText(locale, 'bashoratButton'), 'bs:get')
          .row()
          .text(botText(locale, 'quizButton'), 'gq:start')
          .row()
          .url(botText(locale, 'bashoratAddGroup'), addToGroupLink(links, 'bashorat'))
          .row()
          .url(botText(locale, 'openApp'), miniAppLink(links))
      : new InlineKeyboard()
          .url(botText(locale, 'bashoratAddGroup'), addToGroupLink(links, 'bashorat'))
          .row()
          .webApp(botText(locale, 'openApp'), webAppUrl(links, localizedPath(locale, '/')));
    try {
      await ctx.reply(bashoratText(locale, name, pickBashorat(telegramId, day)), {
        reply_markup: keyboard,
      });
    } catch (error) {
      // No write access or a Telegram 429: the game is light, so it is only logged.
      this.logger.warn(`bashorat not sent to chat ${ctx.chat?.id}: ${String(error)}`);
      return;
    }
    if (isGroup && ctx.chat) await this.rewards.notePlayer(ctx.chat.id, telegramId);
    this.analytics.emit('game_started', {
      platform: 'bot',
      src: isGroup ? 'group' : 'telegram',
      props: { game: 'bashorat2027', chat: isGroup ? 'group' : 'private' },
    });
  }

  /** `/viktorina` or `/start quiz`: starts a button quiz in this chat (Q120). */
  async onQuiz(ctx: Context): Promise<void> {
    const chat = ctx.chat;
    const from = ctx.from;
    if (!chat || !from) return;
    const locale = await this.localeFor(from.id);
    const result = await this.startQuiz(chat, from, locale);
    if (result === 'started') return;
    if (await this.bashorat.allowPost(chat.id, Date.now())) {
      await ctx.reply(botText(locale, quizStartMessage(result)));
    }
  }

  async onQuizButton(ctx: Context): Promise<void> {
    const chat = ctx.chat;
    const from = ctx.from;
    if (!chat || !from) {
      await ctx.answerCallbackQuery();
      return;
    }
    const locale = await this.localeFor(from.id);
    const result = await this.startQuiz(chat, from, locale);
    if (result === 'started') {
      await ctx.answerCallbackQuery();
      return;
    }
    await ctx.answerCallbackQuery({
      text: botText(locale, quizStartMessage(result)),
      show_alert: true,
    });
  }

  private async startQuiz(
    chat: NonNullable<Context['chat']>,
    from: NonNullable<Context['from']>,
    locale: BotLocale,
  ): Promise<QuizStart> {
    const result = await this.quiz.start(chat.id, shortName(from.first_name), locale);
    if (result === 'started') {
      const isGroup = chat.type === 'group' || chat.type === 'supergroup';
      this.analytics.emit('game_started', {
        platform: 'bot',
        src: isGroup ? 'group' : 'telegram',
        props: { game: 'group_quiz', chat: isGroup ? 'group' : 'private' },
      });
    }
    return result;
  }

  /** An answer button: one answer per person; the result is shown only when the question closes. */
  async onQuizAnswer(ctx: Context): Promise<void> {
    const from = ctx.from;
    const match = Array.isArray(ctx.match) ? ctx.match : null;
    if (!from || !match) {
      await ctx.answerCallbackQuery();
      return;
    }
    const locale = await this.localeFor(from.id);
    const result = await this.quiz.answer(
      match[1]!,
      Number(match[2]),
      Number(match[3]),
      from.id,
      shortName(from.first_name),
    );
    await ctx.answerCallbackQuery({
      text: botText(locale, QUIZ_ANSWER_MESSAGES[result]),
      show_alert: result !== 'accepted',
    });
  }

  /** "Turn off / on the daily post" under the daily group post: group admins only. */
  async onDailyToggle(ctx: Context): Promise<void> {
    const chat = ctx.chat;
    const from = ctx.from;
    const match = Array.isArray(ctx.match) ? ctx.match : null;
    if (!chat || !from || !match || chat.type === 'private' || chat.type === 'channel') {
      await ctx.answerCallbackQuery();
      return;
    }
    const locale = await this.localeFor(from.id);
    let admin = false;
    try {
      const member = await ctx.getChatMember(from.id);
      admin = member.status === 'creator' || member.status === 'administrator';
    } catch (error) {
      this.logger.warn(`admin check in ${chat.id} failed: ${String(error)}`);
    }
    if (!admin) {
      await ctx.answerCallbackQuery({
        text: botText(locale, 'groupDailyAdminsOnly'),
        show_alert: true,
      });
      return;
    }
    const off = match[1] === 'off';
    await this.daily.setOff(chat.id, off);
    await ctx.answerCallbackQuery();
    const keyboard = off
      ? new InlineKeyboard().text(botText(locale, 'groupDailyOnButton'), 'gd:on')
      : new InlineKeyboard().text(botText(locale, 'quizButton'), 'gq:start');
    await ctx
      .editMessageText(botText(locale, off ? 'groupDailyOff' : 'groupDailyOn'), {
        reply_markup: keyboard,
      })
      .catch((error: unknown) => this.logger.warn(`daily toggle edit failed: ${String(error)}`));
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

    const old = update.old_chat_member.status;
    const joined =
      (old === 'left' || old === 'kicked') && (mapped === 'member' || mapped === 'administrator');
    if (!joined) return;
    const locale = await this.localeFor(update.from.id);
    try {
      if (chat.type === 'group' || chat.type === 'supergroup') {
        // Added to a group: say how to play right away (TZ 4.5).
        await this.rewards.noteAdder(chat.id, update.from.id);
        await ctx.api.sendMessage(chat.id, botText(locale, 'groupAdded'), {
          reply_markup: this.groupKeyboard(locale),
        });
        // When a prize is set, the adder learns privately what brings it (Q121).
        const hint = await this.rewards.hint(locale, title ?? '');
        if (hint) {
          await ctx.api
            .sendMessage(update.from.id, hint)
            .catch((error: unknown) => this.logger.warn(`reward hint not sent: ${String(error)}`));
        }
      } else if (chat.type === 'channel' && mapped === 'administrator') {
        // Made a channel admin: tell the person who did it what to do next (TZ 2.1).
        await ctx.api.sendMessage(
          update.from.id,
          botText(locale, 'channelAdded', { title: title ?? '' }),
        );
      }
    } catch (error) {
      // No write access (e.g. the person never pressed Start): the join itself is already saved.
      this.logger.warn(`greeting for chat ${chat.id} not sent: ${String(error)}`);
    }
  }
}
