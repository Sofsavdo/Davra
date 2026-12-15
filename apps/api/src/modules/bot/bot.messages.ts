/**
 * Bot texts (TZ 3.3) in uz (Latin), ru and en. Admin overrides come with the translations table (Q11).
 * Placeholders: `{name}`; values are inserted as plain text (no parse mode), so user names cannot inject markup.
 */

export const BOT_LOCALES = ['uz', 'ru', 'en'] as const;
export type BotLocale = (typeof BOT_LOCALES)[number];

const uz = {
  letterReceived:
    '💌 Senga yangi sirli maktub keldi! Kim yozgan? Har kuni bitta so‘z ochiladi — topib ko‘r.',
  welcome:
    'Salom, {name}! 👋\n\n🏔 Davra — do‘stlar bilan bepul o‘yinlar: do‘stlik testi, BLITZ, so‘z o‘yini, duel va sovrinlar.\n\n👇 Boshlash uchun tugmani bos!',
  welcomeShort: 'Do‘stlar bilan bepul o‘yinlar: do‘stlik testi, BLITZ, duel va sovrinlar.',
  welcomeAbout:
    '🏔 Davra — do‘stlar bilan o‘ynaydigan bepul o‘yinlar!\n\n• Do‘stlik testi: do‘sting seni qanchalik biladi?\n• BLITZ va SO‘Z TOP — tezkor bilim o‘yinlari\n• Duel, guruh chellenji, kunlik vazifa\n• Sovrinlar va yutuqlar — hammasi bepul\n\nBoshlash uchun START ni bos.',
  menuButton: 'O‘ynash',
  openApp: 'Davra’ni ochish',
  openQuiz: 'Testni ochish',
  createQuiz: 'Test yaratish',
  quizInvite: 'Sen {name}ni qanchalik yaxshi bilasan? Testni ochib, javob ber!',
  linkConfirmed: 'Telegram ulandi! Endi brauzerga qaytishing mumkin.',
  linkInvalid: 'Bu havola eskirgan. Saytda «Telegramni ulash» tugmasini qayta bos.',
  quizAnswer: '🏔 {friend} tog‘ingga chiqdi: {score}/{total}. Kim tepada? 👀',
  quizDigest: 'Bugun testlaringga yana {count} do‘st javob berdi.',
  viewResults: 'Natijalarni ko‘rish',
  inlineQuizTitle: 'Meni qanchalik yaxshi bilasan?',
  inlineQuizDescription: '{count} ta savol · do‘stlik testi',
  inlineCreate: 'Test yaratish',
  groupAdded:
    'Salom! Men Davra botiman 🎲\n\n🔮 /bashorat — har kim 2027 yil uchun o‘z bashoratini oladi.\n🧠 /viktorina — 5 savollik viktorina, javob tugma bilan beriladi.\n🏁 /challenge — guruh chellenji (so‘z o‘yini: /challenge words). Hamma bitta kartada bellashadi.\n\nPastdagi tugmani bosing yoki buyruqni yozing!',
  startChallenge: '🏁 Chellenjni boshlash',
  channelAdded:
    '✅ Bot «{title}» kanalida admin bo‘ldi. Endi testingiz sahifasida «Kanalimga joylash»ga kanal nomini yozing — bot testni joylaydi va natijalarni o‘zi yangilab turadi.',
  groupHello: 'Salom! Men guruh xabarlarini o‘qimayman — faqat o‘yin kartalarini yuboraman.',
  letterWord: 'Maktubingdan yana bir so‘z ochildi — kim yozganini top!',
  openLetters: 'Maktublarni ochish',
  prizeWon:
    '🎁 Tabriklaymiz! Sen «{prize}» sovrinini yutding. {days} kun ichida «Olish» tugmasini bos, aks holda sovrin boshqaga o‘tadi.',
  prizeExpiring:
    '⏰ «{prize}» sovrinining muddati {days} kundan keyin tugaydi. Foydalanishni unutma!',
  duelResult: '⚔️ {name} duelni tugatdi — natijani ko‘r!',
  duelRematch: '⚔️ {name} sendan revansh so‘ramoqda. Qabul qilasanmi?',
  openDuel: 'Duelni ochish',
  streakReward: '🔥 {days} kun ketma-ket! Yangi mukofot ochildi.',
  streakBurning: '🔥 {days} kunlik seriyang o‘chib qolmasin — bugun bitta o‘yin o‘yna!',
  leaguePromoted: '🏆 Tabriklaymiz! Sen {tier}-ligaga ko‘tarilding.',
  openProgress: 'Yutuqlarim',
  openPrizes: 'Sovrinlarim',
  chooseLanguage: 'Tilni tanla:',
  languageChanged: 'Til o‘zgartirildi: o‘zbekcha.',
  adsTag: '📢 Reklama',
  adsOptOutButton: 'Reklamani o‘chirish',
  channelPostTitle: '🎯 Sen {name}ni qanchalik yaxshi bilasan? Testni yech!',
  channelPostCount: '{count} ta do‘st javob berdi',
  channelPostTop: '🏆 Eng yaxshi bilganlar:',
  channelPostButton: 'Testni boshlash',
  milestoneReached: '🎉 Sen Davra’ning {number}-o‘yinchisisan! Senga maxsus Story kartasi tayyor.',
  openMilestone: 'Kartani ochish',
  gameBlitz: 'BLITZ',
  gameWordTop: 'SO‘Z TOP',
  groupChallengeTitle: '🏁 Guruh chellenji — {game}',
  groupChallengeFinalTitle: '🏆 Chellenj yakunlandi — {game}',
  groupChallengeUntil: '⏰ Tugash vaqti: {until} (Toshkent)',
  groupChallengePlayers: 'Ishtirokchilar: {count}',
  groupChallengePlay: 'O‘ynash',
  groupChallengeNext: 'Yangi chellenj boshlash uchun /challenge buyrug‘ini yozing.',
  groupChallengeNeedApp: 'Chellenj boshlash uchun avval Davra’ni oching.',
  groupChallengeBusy: 'Bu guruhda chellenj allaqachon davom etmoqda.',
  groupChallengeUsage: 'Misol: /challenge, /challenge words, /challenge blitz 48',
  groupChallengeFailed: 'Chellenjni boshlab bo‘lmadi. Birozdan keyin urinib ko‘ring.',
  groupChallengeOnlyGroups: 'Bu buyruq faqat guruhlarda ishlaydi.',
  openGroupChallenge: 'Chellenjni ochish',
  bashoratHeader: '🔮 {name}, 2027 yil uchun bashoratingiz:',
  bashoratLuckyMonth: '📅 Eng omadli oyingiz: {month}',
  bashoratWord: '🌟 Yilingiz so‘zi: {word}',
  bashoratFooter: 'Har kuni yangi bashorat: ertaga yana /bashorat yozing.',
  bashoratAlready: '{name}, bugungi bashoratingiz yuqorida ✨ Ertaga yangisi chiqadi.',
  bashoratBusy: 'Hozir bashoratlar juda ko‘p. Bir daqiqadan keyin bosing.',
  bashoratEnded: '🔮 2027 bashorat mavsumi tugadi. Davra’da boshqa o‘yinlar kutmoqda!',
  bashoratButton: '🔮 Menga ham bashorat',
  bashoratAddGroup: '➕ Guruhingizga qo‘shing',
  quizButton: '🧠 Viktorinani boshlash',
  quizQuestion:
    '🧠 Savol {n}/{total}\n\n{text}\n\n{options}\n\n⏱ {seconds} soniya. Tugmani bosing!',
  quizReveal: '✅ To‘g‘ri javob: {answer}',
  quizFirst: '🏅 Birinchi topganlar: {names}',
  quizNobodyRight: 'Bu safar hech kim topmadi.',
  quizAnswered: 'Javob berganlar: {count}',
  quizFinal: '🏆 Viktorina tugadi!\n\n{board}\n\nYana bir raund o‘ynaysizmi?',
  quizFinalEmpty: '🏁 Viktorina tugadi, lekin hech kim javob bermadi. Yana urinib ko‘ramizmi?',
  quizAgain: '🔁 Yana o‘ynash',
  quizAccepted: 'Javobingiz qabul qilindi ✅ Natija 30 soniyadan keyin chiqadi.',
  quizAlreadyAnswered: 'Siz bu savolga javob berib bo‘ldingiz.',
  quizTooLate: 'Bu savolning vaqti tugadi.',
  quizRunning: 'Bu guruhda viktorina hozir ketyapti, savollarga javob bering!',
  quizLimit: 'Bu soat uchun viktorinalar yetarli. Birozdan keyin yana boshlang.',
  quizUnavailable: 'Viktorina hozir ishlamayapti. Keyinroq urinib ko‘ring.',
  quizStarted: '🧠 {name} viktorina boshladi! {total} ta savol, har biriga {seconds} soniya.',
  groupDaily:
    '☀️ Bugungi guruh o‘yini!\n\n🧠 {total} savollik viktorina: kim tezroq topadi?\n🔮 2027 yil bashoratingizni ham oling.\n\nPastdagi tugmani bosing.',
  groupDailyNoBashorat:
    '☀️ Bugungi guruh o‘yini!\n\n🧠 {total} savollik viktorina: kim tezroq topadi?\n\nPastdagi tugmani bosing.',
  groupDailyOffButton: '🔕 Kunlik xabarni o‘chirish',
  groupDailyOnButton: '🔔 Kunlik xabarni yoqish',
  groupDailyOff:
    'Kunlik o‘yin xabari bu guruhda o‘chirildi. Qayta yoqish uchun pastdagi tugmani bosing.',
  groupDailyOn: 'Kunlik o‘yin xabari yoqildi. Ertadan yana keladi.',
  groupDailyAdminsOnly: 'Buni faqat guruh adminlari o‘zgartira oladi.',
  groupAddRewardHint:
    '🎁 Davra’ni “{title}” guruhiga qo‘shganingiz uchun rahmat! {days} kun ichida u yerda kamida {players} kishi viktorina o‘ynasa yoki bashorat olsa, sizga sovg‘a beriladi: {prize}.',
  adsOptedOut: 'Tushunarli, endi reklama xabarlari yuborilmaydi.',
} as const;

export type BotMessageKey = keyof typeof uz;

const ru: Record<BotMessageKey, string> = {
  letterReceived:
    '💌 Тебе пришло новое тайное письмо! Кто написал? Каждый день открывается одно слово — попробуй угадать.',
  welcome:
    'Привет, {name}! 👋\n\n🏔 Davra — бесплатные игры с друзьями: тест дружбы, BLITZ, игра в слова, дуэли и призы.\n\n👇 Нажми на кнопку, чтобы начать!',
  welcomeShort: 'Бесплатные игры с друзьями: тест дружбы, BLITZ, дуэли и призы.',
  welcomeAbout:
    '🏔 Davra — бесплатные игры с друзьями!\n\n• Тест дружбы: насколько друг знает тебя?\n• BLITZ и SO‘Z TOP — быстрые игры на знания\n• Дуэли, групповые челленджи, ежедневное задание\n• Призы и достижения — всё бесплатно\n\nНажми START, чтобы начать.',
  menuButton: 'Играть',
  openApp: 'Открыть Davra',
  openQuiz: 'Открыть тест',
  createQuiz: 'Создать тест',
  quizInvite: 'Насколько хорошо ты знаешь {name}? Открой тест и ответь!',
  linkConfirmed: 'Telegram подключён! Можно вернуться в браузер.',
  linkInvalid: 'Ссылка устарела. Нажми «Подключить Telegram» на сайте ещё раз.',
  quizAnswer: '🏔 {friend} поднялся(ась) на твою гору: {score}/{total}. Кто на вершине? 👀',
  quizDigest: 'Сегодня на твои тесты ответили ещё {count} друзей.',
  viewResults: 'Посмотреть результаты',
  inlineQuizTitle: 'Насколько хорошо ты меня знаешь?',
  inlineQuizDescription: 'Вопросов: {count} · тест дружбы',
  inlineCreate: 'Создать тест',
  groupAdded:
    'Привет! Я бот Davra 🎲\n\n🔮 /bashorat — каждый получит своё предсказание на 2027 год.\n🧠 /viktorina — викторина из 5 вопросов, ответы кнопками.\n🏁 /challenge — групповой челлендж (игра в слова: /challenge words). Все соревнуются на одной карточке.\n\nНажмите кнопку ниже или напишите команду!',
  startChallenge: '🏁 Начать челлендж',
  channelAdded:
    '✅ Бот стал админом канала «{title}». Теперь на странице теста в «Опубликовать в канале» укажите канал — бот опубликует тест и сам будет обновлять результаты.',
  groupHello: 'Привет! Я не читаю сообщения группы — только отправляю игровые карточки.',
  letterWord: 'В твоём письме открылось ещё одно слово — угадай, кто написал!',
  openLetters: 'Открыть письма',
  prizeWon:
    '🎁 Поздравляем! Ты выиграл приз «{prize}». Нажми «Получить» в течение {days} дн., иначе приз уйдёт другому.',
  prizeExpiring: '⏰ Срок приза «{prize}» истекает через {days} дн. Не забудь им воспользоваться!',
  duelResult: '⚔️ {name} завершил дуэль — посмотри результат!',
  duelRematch: '⚔️ {name} предлагает реванш. Принимаешь?',
  openDuel: 'Открыть дуэль',
  streakReward: '🔥 {days} дн. подряд! Открыта новая награда.',
  streakBurning: '🔥 Твоя серия в {days} дн. под угрозой — сыграй сегодня хотя бы раз!',
  leaguePromoted: '🏆 Поздравляем! Ты перешёл в лигу {tier}.',
  openProgress: 'Мои достижения',
  openPrizes: 'Мои призы',
  chooseLanguage: 'Выбери язык:',
  languageChanged: 'Язык изменён: русский.',
  adsTag: '📢 Реклама',
  adsOptOutButton: 'Отключить рекламу',
  channelPostTitle: '🎯 Как хорошо ты знаешь {name}? Пройди тест!',
  channelPostCount: 'Друзей ответило: {count}',
  channelPostTop: '🏆 Знают лучше всех:',
  channelPostButton: 'Начать тест',
  milestoneReached: '🎉 Ты — {number}-й игрок Davra! Для тебя готова особая карточка для Story.',
  openMilestone: 'Открыть карточку',
  gameBlitz: 'BLITZ',
  gameWordTop: 'SO‘Z TOP',
  groupChallengeTitle: '🏁 Групповой челлендж — {game}',
  groupChallengeFinalTitle: '🏆 Челлендж завершён — {game}',
  groupChallengeUntil: '⏰ До: {until} (Ташкент)',
  groupChallengePlayers: 'Участников: {count}',
  groupChallengePlay: 'Играть',
  groupChallengeNext: 'Чтобы начать новый челлендж, отправьте /challenge.',
  groupChallengeNeedApp: 'Чтобы начать челлендж, сначала откройте Davra.',
  groupChallengeBusy: 'В этой группе уже идёт челлендж.',
  groupChallengeUsage: 'Пример: /challenge, /challenge words, /challenge blitz 48',
  groupChallengeFailed: 'Не удалось начать челлендж. Попробуйте позже.',
  groupChallengeOnlyGroups: 'Эта команда работает только в группах.',
  openGroupChallenge: 'Открыть челлендж',
  bashoratHeader: '🔮 {name}, ваше предсказание на 2027 год:',
  bashoratLuckyMonth: '📅 Самый удачный месяц: {month}',
  bashoratWord: '🌟 Слово вашего года: {word}',
  bashoratFooter: 'Каждый день новое предсказание: завтра снова напишите /bashorat.',
  bashoratAlready: '{name}, ваше предсказание на сегодня уже выше ✨ Завтра будет новое.',
  bashoratBusy: 'Сейчас очень много предсказаний. Нажмите через минуту.',
  bashoratEnded: '🔮 Сезон предсказаний на 2027 год закончился. В Davra ждут другие игры!',
  bashoratButton: '🔮 И мне предсказание',
  bashoratAddGroup: '➕ Добавить в свою группу',
  quizButton: '🧠 Начать викторину',
  quizQuestion: '🧠 Вопрос {n}/{total}\n\n{text}\n\n{options}\n\n⏱ {seconds} секунд. Жмите кнопку!',
  quizReveal: '✅ Правильный ответ: {answer}',
  quizFirst: '🏅 Первыми ответили: {names}',
  quizNobodyRight: 'На этот раз никто не угадал.',
  quizAnswered: 'Ответили: {count}',
  quizFinal: '🏆 Викторина окончена!\n\n{board}\n\nСыграем ещё раунд?',
  quizFinalEmpty: '🏁 Викторина окончена, но никто не ответил. Попробуем ещё раз?',
  quizAgain: '🔁 Играть ещё',
  quizAccepted: 'Ответ принят ✅ Результат через 30 секунд.',
  quizAlreadyAnswered: 'Вы уже ответили на этот вопрос.',
  quizTooLate: 'Время на этот вопрос вышло.',
  quizRunning: 'В этой группе уже идёт викторина, отвечайте на вопросы!',
  quizLimit: 'На этот час викторин достаточно. Начните чуть позже.',
  quizUnavailable: 'Викторина сейчас недоступна. Попробуйте позже.',
  quizStarted: '🧠 {name} начинает викторину! {total} вопросов, на каждый {seconds} секунд.',
  groupDaily:
    '☀️ Игра дня для группы!\n\n🧠 Викторина из {total} вопросов: кто ответит быстрее?\n🔮 И получите своё предсказание на 2027 год.\n\nЖмите кнопку ниже.',
  groupDailyNoBashorat:
    '☀️ Игра дня для группы!\n\n🧠 Викторина из {total} вопросов: кто ответит быстрее?\n\nЖмите кнопку ниже.',
  groupDailyOffButton: '🔕 Отключить ежедневное сообщение',
  groupDailyOnButton: '🔔 Включить ежедневное сообщение',
  groupDailyOff:
    'Ежедневное сообщение с игрой в этой группе отключено. Чтобы включить снова, нажмите кнопку ниже.',
  groupDailyOn: 'Ежедневное сообщение с игрой включено. Следующее придёт завтра.',
  groupDailyAdminsOnly: 'Это могут изменить только администраторы группы.',
  groupAddRewardHint:
    '🎁 Спасибо, что добавили Davra в группу «{title}»! Если за {days} дней там сыграют в викторину или получат предсказание хотя бы {players} человек, вы получите подарок: {prize}.',
  adsOptedOut: 'Готово, рекламные сообщения больше не придут.',
};

const en: Record<BotMessageKey, string> = {
  letterReceived:
    '💌 You got a new secret letter! Who wrote it? One word opens every day — try to guess.',
  welcome:
    'Hi, {name}! 👋\n\n🏔 Davra is free games with friends: the friendship test, BLITZ, word games, duels and prizes.\n\n👇 Tap the button to start!',
  welcomeShort: 'Free games with friends: friendship test, BLITZ, duels and prizes.',
  welcomeAbout:
    '🏔 Davra — free games to play with friends!\n\n• Friendship test: how well does your friend know you?\n• BLITZ and SO‘Z TOP — quick knowledge games\n• Duels, group challenges, the daily task\n• Prizes and achievements — all free\n\nTap START to begin.',
  menuButton: 'Play',
  openApp: 'Open Davra',
  openQuiz: 'Open the test',
  createQuiz: 'Create a test',
  quizInvite: 'How well do you know {name}? Open the test and answer!',
  linkConfirmed: 'Telegram connected! You can go back to the browser.',
  linkInvalid: 'This link has expired. Tap “Connect Telegram” on the site again.',
  quizAnswer: '🏔 {friend} climbed your mountain: {score}/{total}. Who is on top? 👀',
  quizDigest: '{count} more friends answered your tests today.',
  viewResults: 'See results',
  inlineQuizTitle: 'How well do you know me?',
  inlineQuizDescription: '{count} questions · friendship test',
  inlineCreate: 'Create a test',
  groupAdded:
    'Hi! I’m the Davra bot 🎲\n\n🔮 /bashorat — everyone gets their own prediction for 2027.\n🧠 /viktorina — a 5-question quiz, answered with buttons.\n🏁 /challenge — a group challenge (word game: /challenge words). Everyone competes on one card.\n\nPress a button below or send a command!',
  startChallenge: '🏁 Start a challenge',
  channelAdded:
    '✅ The bot is now an admin of “{title}”. On your test’s page, enter the channel under “Post to my channel” — the bot posts the test and keeps the results up to date.',
  groupHello: 'Hi! I don’t read group messages — I only post game cards.',
  letterWord: 'Another word opened in your letter — guess who wrote it!',
  openLetters: 'Open letters',
  prizeWon:
    '🎁 Congratulations! You won the prize “{prize}”. Press “Claim” within {days} days or it goes to someone else.',
  prizeExpiring: '⏰ Your prize “{prize}” expires in {days} days. Do not forget to use it!',
  duelResult: '⚔️ {name} finished the duel — see the result!',
  duelRematch: '⚔️ {name} wants a rematch. Do you accept?',
  openDuel: 'Open duel',
  streakReward: '🔥 {days} days in a row! A new reward is unlocked.',
  streakBurning: '🔥 Your {days}-day streak is at risk — play one game today!',
  leaguePromoted: '🏆 Congratulations! You moved up to league {tier}.',
  openProgress: 'My progress',
  openPrizes: 'My prizes',
  chooseLanguage: 'Choose your language:',
  languageChanged: 'Language changed: English.',
  adsTag: '📢 Advertisement',
  adsOptOutButton: 'Turn off ads',
  channelPostTitle: '🎯 How well do you know {name}? Take the quiz!',
  channelPostCount: 'Friends who answered: {count}',
  channelPostTop: '🏆 Know them best:',
  channelPostButton: 'Start the quiz',
  milestoneReached:
    '🎉 You are Davra player number {number}! A special Story card is ready for you.',
  openMilestone: 'Open the card',
  gameBlitz: 'BLITZ',
  gameWordTop: 'SO‘Z TOP',
  groupChallengeTitle: '🏁 Group challenge — {game}',
  groupChallengeFinalTitle: '🏆 Challenge finished — {game}',
  groupChallengeUntil: '⏰ Ends: {until} (Tashkent)',
  groupChallengePlayers: 'Players: {count}',
  groupChallengePlay: 'Play',
  groupChallengeNext: 'Send /challenge to start the next one.',
  groupChallengeNeedApp: 'Open Davra first to start a challenge.',
  groupChallengeBusy: 'A challenge is already running in this group.',
  groupChallengeUsage: 'Example: /challenge, /challenge words, /challenge blitz 48',
  groupChallengeFailed: 'Could not start the challenge. Try again later.',
  groupChallengeOnlyGroups: 'This command works in groups only.',
  openGroupChallenge: 'Open the challenge',
  bashoratHeader: '🔮 {name}, your prediction for 2027:',
  bashoratLuckyMonth: '📅 Your luckiest month: {month}',
  bashoratWord: '🌟 Your word of the year: {word}',
  bashoratFooter: 'A new prediction every day: send /bashorat again tomorrow.',
  bashoratAlready: '{name}, today’s prediction is above ✨ A new one comes tomorrow.',
  bashoratBusy: 'Lots of predictions right now. Tap again in a minute.',
  bashoratEnded: '🔮 The 2027 prediction season is over. Other games are waiting in Davra!',
  bashoratButton: '🔮 Predict mine too',
  bashoratAddGroup: '➕ Add to your group',
  quizButton: '🧠 Start the quiz',
  quizQuestion:
    '🧠 Question {n}/{total}\n\n{text}\n\n{options}\n\n⏱ {seconds} seconds. Tap a button!',
  quizReveal: '✅ Correct answer: {answer}',
  quizFirst: '🏅 First to get it: {names}',
  quizNobodyRight: 'Nobody got this one.',
  quizAnswered: 'Answers: {count}',
  quizFinal: '🏆 The quiz is over!\n\n{board}\n\nPlay another round?',
  quizFinalEmpty: '🏁 The quiz is over, but nobody answered. Try again?',
  quizAgain: '🔁 Play again',
  quizAccepted: 'Answer saved ✅ The result comes in 30 seconds.',
  quizAlreadyAnswered: 'You have already answered this question.',
  quizTooLate: 'Time is up for this question.',
  quizRunning: 'A quiz is already running in this group, answer the questions!',
  quizLimit: 'That is enough quizzes for this hour. Start another a bit later.',
  quizUnavailable: 'The quiz is not available right now. Try again later.',
  quizStarted: '🧠 {name} started a quiz! {total} questions, {seconds} seconds each.',
  groupDaily:
    '☀️ Today’s group game!\n\n🧠 A {total}-question quiz: who answers fastest?\n🔮 Get your 2027 prediction too.\n\nTap a button below.',
  groupDailyNoBashorat:
    '☀️ Today’s group game!\n\n🧠 A {total}-question quiz: who answers fastest?\n\nTap a button below.',
  groupDailyOffButton: '🔕 Turn off the daily post',
  groupDailyOnButton: '🔔 Turn on the daily post',
  groupDailyOff:
    'The daily game post is off in this group. Tap the button below to turn it back on.',
  groupDailyOn: 'The daily game post is on. The next one comes tomorrow.',
  groupDailyAdminsOnly: 'Only group admins can change this.',
  groupAddRewardHint:
    '🎁 Thanks for adding Davra to “{title}”! If at least {players} people play the quiz or get a prediction there within {days} days, you get a gift: {prize}.',
  adsOptedOut: 'Done — you will not get ad messages any more.',
};

export const BOT_MESSAGES: Record<BotLocale, Record<BotMessageKey, string>> = { uz, ru, en };

export function botLocale(value: string | null | undefined): BotLocale {
  const short = value?.slice(0, 2).toLowerCase();
  return (BOT_LOCALES as readonly string[]).includes(short ?? '') ? (short as BotLocale) : 'uz';
}

export function botText(
  locale: BotLocale,
  key: BotMessageKey,
  params: Record<string, string | number> = {},
): string {
  return BOT_MESSAGES[locale][key].replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** Path of a web page in the user's language; Uzbek is the default and has no prefix. */
export function localizedPath(locale: BotLocale, path: string): string {
  return locale === 'uz' ? path : `/${locale}${path === '/' ? '' : path}`;
}

export const LANGUAGE_BUTTONS: { locale: BotLocale; label: string; short: string }[] = [
  { locale: 'uz', label: '🇺🇿 O‘zbekcha', short: '🇺🇿 UZ' },
  { locale: 'ru', label: '🇷🇺 Русский', short: '🇷🇺 RU' },
  { locale: 'en', label: '🇬🇧 English', short: '🇬🇧 EN' },
];
