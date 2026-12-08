/**
 * Extra BLITZ content (TZ 4.4) so a 10-question round is not the same ten every time.
 * Real launch content (3 000+ questions) still goes through the admin importer (Q78).
 */
import type { SeedBlitz } from './blitz-questions';

type Facts = Record<'uz' | 'ru' | 'en', [string, string, string, string, string]>;
type Word = { en: string; uz: string; ru: string; wrongUz: string[]; wrongRu: string[] };

export const MORE_GENERAL: Facts[] = [
  {
    uz: ['Dunyodagi eng uzun daryo qaysi?', 'Nil', 'Amazonka', 'Volga', 'Sirdaryo'],
    ru: ['Какая река самая длинная в мире?', 'Нил', 'Амазонка', 'Волга', 'Сырдарья'],
    en: ['Which is the longest river in the world?', 'Nile', 'Amazon', 'Volga', 'Syr Darya'],
  },
  {
    uz: ['Quyosh tizimida nechta sayyora bor?', '8', '7', '9', '10'],
    ru: ['Сколько планет в Солнечной системе?', '8', '7', '9', '10'],
    en: ['How many planets are in the Solar System?', '8', '7', '9', '10'],
  },
  {
    uz: ['Amir Temur qaysi shaharni poytaxt qilgan?', 'Samarqand', 'Toshkent', 'Xiva', 'Qo‘qon'],
    ru: ['Какой город сделал столицей Амир Темур?', 'Самарканд', 'Ташкент', 'Хива', 'Коканд'],
    en: ['Which city did Amir Timur make his capital?', 'Samarkand', 'Tashkent', 'Khiva', 'Kokand'],
  },
  {
    uz: ['Odam tanasida nechta suyak bor (kattalarda)?', '206', '150', '300', '180'],
    ru: ['Сколько костей у взрослого человека?', '206', '150', '300', '180'],
    en: ['How many bones does an adult human have?', '206', '150', '300', '180'],
  },
  {
    uz: ['Qaysi gaz o‘simliklar uchun zarur?', 'Karbonat angidrid', 'Geliy', 'Neon', 'Argon'],
    ru: ['Какой газ нужен растениям для фотосинтеза?', 'Углекислый газ', 'Гелий', 'Неон', 'Аргон'],
    en: [
      'Which gas do plants need for photosynthesis?',
      'Carbon dioxide',
      'Helium',
      'Neon',
      'Argon',
    ],
  },
  {
    uz: ['Dunyodagi eng baland tog‘ qaysi?', 'Everest', 'Elbrus', 'Kilimanjaro', 'Mont-Blan'],
    ru: ['Какая гора самая высокая в мире?', 'Эверест', 'Эльбрус', 'Килиманджаро', 'Монблан'],
    en: [
      'What is the highest mountain in the world?',
      'Everest',
      'Elbrus',
      'Kilimanjaro',
      'Mont Blanc',
    ],
  },
  {
    uz: ['Yilda necha oy bor?', '12', '10', '11', '13'],
    ru: ['Сколько месяцев в году?', '12', '10', '11', '13'],
    en: ['How many months are there in a year?', '12', '10', '11', '13'],
  },
  {
    uz: ['Navro‘z qaysi faslda nishonlanadi?', 'Bahor', 'Qish', 'Yoz', 'Kuz'],
    ru: ['В какое время года отмечают Навруз?', 'Весной', 'Зимой', 'Летом', 'Осенью'],
    en: ['In which season is Navruz celebrated?', 'Spring', 'Winter', 'Summer', 'Autumn'],
  },
  {
    uz: ['Ona sayyoramiz atrofida aylanadigan yo‘ldosh qaysi?', 'Oy', 'Mars', 'Quyosh', 'Venera'],
    ru: ['Какой естественный спутник вращается вокруг Земли?', 'Луна', 'Марс', 'Солнце', 'Венера'],
    en: ['Which natural satellite orbits the Earth?', 'The Moon', 'Mars', 'The Sun', 'Venus'],
  },
  {
    uz: ['Qaysi hayvon “cho‘l kemasi” deyiladi?', 'Tuya', 'Ot', 'Eshak', 'Qo‘y'],
    ru: ['Какое животное называют «кораблём пустыни»?', 'Верблюд', 'Лошадь', 'Осёл', 'Овца'],
    en: ['Which animal is called the “ship of the desert”?', 'Camel', 'Horse', 'Goat', 'Sheep'],
  },
  {
    uz: [
      'Qaysi okean Osiyo va Amerika o‘rtasida?',
      'Tinch okeani',
      'Hind okeani',
      'Atlantika',
      'Shimoliy Muz',
    ],
    ru: [
      'Какой океан между Азией и Америкой?',
      'Тихий',
      'Индийский',
      'Атлантический',
      'Северный Ледовитый',
    ],
    en: ['Which ocean lies between Asia and America?', 'Pacific', 'Indian', 'Atlantic', 'Arctic'],
  },
  {
    uz: ['Shaxmatda nechta katak bor?', '64', '49', '81', '100'],
    ru: ['Сколько клеток на шахматной доске?', '64', '49', '81', '100'],
    en: ['How many squares are on a chessboard?', '64', '49', '81', '100'],
  },
  {
    uz: ['Qaysi metall suyuq holatda bo‘ladi?', 'Simob', 'Temir', 'Mis', 'Alyuminiy'],
    ru: ['Какой металл жидкий при комнатной температуре?', 'Ртуть', 'Железо', 'Медь', 'Алюминий'],
    en: ['Which metal is liquid at room temperature?', 'Mercury', 'Iron', 'Copper', 'Aluminium'],
  },
  {
    uz: [
      'Qaysi shahar “Sharq marvaridi” nomi bilan mashhur?',
      'Samarqand',
      'Namangan',
      'Nukus',
      'Termiz',
    ],
    ru: [
      'Какой город известен как «жемчужина Востока»?',
      'Самарканд',
      'Наманган',
      'Нукус',
      'Термез',
    ],
    en: [
      'Which city is known as the “pearl of the East”?',
      'Samarkand',
      'Namangan',
      'Nukus',
      'Termez',
    ],
  },
  {
    uz: ['Bir soatda necha daqiqa bor?', '60', '50', '100', '30'],
    ru: ['Сколько минут в часе?', '60', '50', '100', '30'],
    en: ['How many minutes are there in an hour?', '60', '50', '100', '30'],
  },
  {
    uz: ['Qaysi rang qizil va ko‘k aralashmasidan chiqadi?', 'Binafsha', 'Yashil', 'Sariq', 'Oq'],
    ru: ['Какой цвет получится из красного и синего?', 'Фиолетовый', 'Зелёный', 'Жёлтый', 'Белый'],
    en: ['Which colour do red and blue make?', 'Purple', 'Green', 'Yellow', 'White'],
  },
  {
    uz: [
      'Dunyoda eng ko‘p aholi yashaydigan qit’a qaysi?',
      'Osiyo',
      'Afrika',
      'Yevropa',
      'Amerika',
    ],
    ru: ['На каком материке живёт больше всего людей?', 'Азия', 'Африка', 'Европа', 'Америка'],
    en: ['Which continent has the most people?', 'Asia', 'Africa', 'Europe', 'South America'],
  },
  {
    uz: ['Mushuk qanday ovoz chiqaradi?', 'Miyov', 'Vov', 'Mu', 'Qur-qur'],
    ru: ['Какой звук издаёт кошка?', 'Мяу', 'Гав', 'Му', 'Кудах'],
    en: ['What sound does a cat make?', 'Meow', 'Woof', 'Moo', 'Cluck'],
  },
  {
    uz: ['Qaysi sayyora “Qizil sayyora” deyiladi?', 'Mars', 'Yupiter', 'Saturn', 'Merkuriy'],
    ru: ['Какую планету называют «Красной»?', 'Марс', 'Юпитер', 'Сатурн', 'Меркурий'],
    en: ['Which planet is called the “Red Planet”?', 'Mars', 'Jupiter', 'Saturn', 'Mercury'],
  },
  {
    uz: ['Futbol jamoasida maydonda nechta o‘yinchi bo‘ladi?', '11', '9', '10', '12'],
    ru: ['Сколько игроков в футбольной команде на поле?', '11', '9', '10', '12'],
    en: ['How many players does a football team have on the pitch?', '11', '9', '10', '12'],
  },
  {
    uz: ['Suv necha darajada qaynaydi (Selsiy)?', '100', '90', '120', '80'],
    ru: ['При какой температуре кипит вода (°C)?', '100', '90', '120', '80'],
    en: ['At what temperature does water boil (°C)?', '100', '90', '120', '80'],
  },
  {
    uz: ['Qaysi hayvon asal beradi?', 'Asalari', 'Chumoli', 'Pashsha', 'Qo‘ng‘iz'],
    ru: ['Какое насекомое делает мёд?', 'Пчела', 'Муравей', 'Муха', 'Жук'],
    en: ['Which insect makes honey?', 'Bee', 'Ant', 'Fly', 'Beetle'],
  },
  {
    uz: ['Dunyodagi eng katta quruqlik hayvoni qaysi?', 'Fil', 'Jirafa', 'Ayiq', 'Begemot'],
    ru: ['Какое наземное животное самое большое?', 'Слон', 'Жираф', 'Медведь', 'Бегемот'],
    en: ['What is the largest land animal?', 'Elephant', 'Giraffe', 'Bear', 'Hippo'],
  },
  {
    uz: ['Qaysi oy eng qisqa?', 'Fevral', 'Aprel', 'Iyun', 'Sentyabr'],
    ru: ['Какой месяц самый короткий?', 'Февраль', 'Апрель', 'Июнь', 'Сентябрь'],
    en: ['Which month is the shortest?', 'February', 'April', 'June', 'September'],
  },
  {
    uz: ['Odam nima bilan nafas oladi?', 'O‘pka', 'Jigar', 'Oshqozon', 'Buyrak'],
    ru: ['Какой орган отвечает за дыхание?', 'Лёгкие', 'Печень', 'Желудок', 'Почки'],
    en: ['Which organ do we breathe with?', 'Lungs', 'Liver', 'Stomach', 'Kidneys'],
  },
  {
    uz: ['Olimpiya o‘yinlari necha yilda bir o‘tkaziladi?', '4', '2', '3', '5'],
    ru: ['Как часто проходят летние Олимпийские игры (лет)?', '4', '2', '3', '5'],
    en: ['How often are the Summer Olympics held (years)?', '4', '2', '3', '5'],
  },
  {
    uz: ['Bir yilda necha fasl bor?', '4', '3', '5', '6'],
    ru: ['Сколько времён года в году?', '4', '3', '5', '6'],
    en: ['How many seasons are there in a year?', '4', '3', '5', '6'],
  },
  {
    uz: ['Qaysi hayvon uchadigan sutemizuvchi?', 'Ko‘rshapalak', 'Burgut', 'Kaptar', 'Qarg‘a'],
    ru: ['Какое млекопитающее умеет летать?', 'Летучая мышь', 'Орёл', 'Голубь', 'Ворона'],
    en: ['Which mammal can fly?', 'Bat', 'Eagle', 'Pigeon', 'Crow'],
  },
  {
    uz: ['Uchburchakda nechta burchak bor?', '3', '4', '5', '2'],
    ru: ['Сколько углов у треугольника?', '3', '4', '5', '2'],
    en: ['How many angles does a triangle have?', '3', '4', '5', '2'],
  },
  {
    uz: ['Qaysi sayyorada halqalar eng mashhur?', 'Saturn', 'Mars', 'Venera', 'Merkuriy'],
    ru: ['У какой планеты самые известные кольца?', 'Сатурн', 'Марс', 'Венера', 'Меркурий'],
    en: ['Which planet is famous for its rings?', 'Saturn', 'Mars', 'Venus', 'Mercury'],
  },
  {
    uz: ['Bir kunda necha soat bor?', '24', '12', '48', '60'],
    ru: ['Сколько часов в сутках?', '24', '12', '48', '60'],
    en: ['How many hours are there in a day?', '24', '12', '48', '60'],
  },
  {
    uz: [
      'Qimiz an’anaviy ravishda qaysi hayvon sutidan tayyorlanadi?',
      'Biyaning',
      'Echkining',
      'Qo‘yning',
      'Tuyaning',
    ],
    ru: [
      'Из какого молока традиционно делают кумыс?',
      'Кобыльего',
      'Козьего',
      'Овечьего',
      'Верблюжьего',
    ],
    en: ['Which milk is kumis traditionally made from?', 'Mare’s', 'Goat’s', 'Sheep’s', 'Camel’s'],
  },
  {
    uz: [
      'Antarktidada yashaydigan uchmaydigan qush qaysi?',
      'Pingvin',
      'Burgut',
      'Qirg‘ovul',
      'Laylak',
    ],
    ru: ['Какая нелетающая птица живёт в Антарктиде?', 'Пингвин', 'Орёл', 'Фазан', 'Аист'],
    en: ['Which flightless bird lives in Antarctica?', 'Penguin', 'Eagle', 'Pheasant', 'Stork'],
  },
];

export const MORE_WORDS: Word[] = [
  {
    en: 'cat',
    uz: 'mushuk',
    ru: 'кошка',
    wrongUz: ['it', 'sigir', 'ot'],
    wrongRu: ['собака', 'корова', 'лошадь'],
  },
  {
    en: 'dog',
    uz: 'it',
    ru: 'собака',
    wrongUz: ['mushuk', 'qo‘y', 'echki'],
    wrongRu: ['кошка', 'овца', 'коза'],
  },
  {
    en: 'red',
    uz: 'qizil',
    ru: 'красный',
    wrongUz: ['ko‘k', 'yashil', 'sariq'],
    wrongRu: ['синий', 'зелёный', 'жёлтый'],
  },
  {
    en: 'big',
    uz: 'katta',
    ru: 'большой',
    wrongUz: ['kichik', 'uzun', 'yangi'],
    wrongRu: ['маленький', 'длинный', 'новый'],
  },
  {
    en: 'mother',
    uz: 'ona',
    ru: 'мама',
    wrongUz: ['ota', 'aka', 'opa'],
    wrongRu: ['папа', 'брат', 'сестра'],
  },
  {
    en: 'happy',
    uz: 'xursand',
    ru: 'счастливый',
    wrongUz: ['xafa', 'charchagan', 'och'],
    wrongRu: ['грустный', 'уставший', 'голодный'],
  },
  {
    en: 'tea',
    uz: 'choy',
    ru: 'чай',
    wrongUz: ['qahva', 'sut', 'sharbat'],
    wrongRu: ['кофе', 'молоко', 'сок'],
  },
  {
    en: 'car',
    uz: 'mashina',
    ru: 'машина',
    wrongUz: ['velosiped', 'poyezd', 'samolyot'],
    wrongRu: ['велосипед', 'поезд', 'самолёт'],
  },
  {
    en: 'money',
    uz: 'pul',
    ru: 'деньги',
    wrongUz: ['vaqt', 'kalit', 'sumka'],
    wrongRu: ['время', 'ключ', 'сумка'],
  },
  {
    en: 'window',
    uz: 'deraza',
    ru: 'окно',
    wrongUz: ['eshik', 'devor', 'tom'],
    wrongRu: ['дверь', 'стена', 'крыша'],
  },
  {
    en: 'fast',
    uz: 'tez',
    ru: 'быстрый',
    wrongUz: ['sekin', 'baland', 'past'],
    wrongRu: ['медленный', 'высокий', 'низкий'],
  },
  {
    en: 'winter',
    uz: 'qish',
    ru: 'зима',
    wrongUz: ['yoz', 'bahor', 'kuz'],
    wrongRu: ['лето', 'весна', 'осень'],
  },
  {
    en: 'eat',
    uz: 'yemoq',
    ru: 'есть',
    wrongUz: ['ichmoq', 'uxlamoq', 'yurmoq'],
    wrongRu: ['пить', 'спать', 'идти'],
  },
  {
    en: 'read',
    uz: 'o‘qimoq',
    ru: 'читать',
    wrongUz: ['yozmoq', 'kulmoq', 'sotmoq'],
    wrongRu: ['писать', 'смеяться', 'продавать'],
  },
  {
    en: 'ten',
    uz: 'o‘n',
    ru: 'десять',
    wrongUz: ['besh', 'yetti', 'yigirma'],
    wrongRu: ['пять', 'семь', 'двадцать'],
  },
  {
    en: 'brother',
    uz: 'aka',
    ru: 'брат',
    wrongUz: ['opa', 'amaki', 'bobo'],
    wrongRu: ['сестра', 'дядя', 'дедушка'],
  },
  {
    en: 'milk',
    uz: 'sut',
    ru: 'молоко',
    wrongUz: ['suv', 'choy', 'qaymoq'],
    wrongRu: ['вода', 'чай', 'сливки'],
  },
  {
    en: 'table',
    uz: 'stol',
    ru: 'стол',
    wrongUz: ['stul', 'karavot', 'shkaf'],
    wrongRu: ['стул', 'кровать', 'шкаф'],
  },
  {
    en: 'rain',
    uz: 'yomg‘ir',
    ru: 'дождь',
    wrongUz: ['qor', 'shamol', 'tuman'],
    wrongRu: ['снег', 'ветер', 'туман'],
  },
  {
    en: 'cold',
    uz: 'sovuq',
    ru: 'холодный',
    wrongUz: ['issiq', 'yumshoq', 'qattiq'],
    wrongRu: ['горячий', 'мягкий', 'твёрдый'],
  },
  {
    en: 'old',
    uz: 'qari',
    ru: 'старый',
    wrongUz: ['yosh', 'yangi', 'go‘zal'],
    wrongRu: ['молодой', 'новый', 'красивый'],
  },
  {
    en: 'sleep',
    uz: 'uxlamoq',
    ru: 'спать',
    wrongUz: ['yugurmoq', 'o‘ynamoq', 'ishlamoq'],
    wrongRu: ['бегать', 'играть', 'работать'],
  },
  {
    en: 'door',
    uz: 'eshik',
    ru: 'дверь',
    wrongUz: ['deraza', 'devor', 'tom'],
    wrongRu: ['окно', 'стена', 'крыша'],
  },
  {
    en: 'tree',
    uz: 'daraxt',
    ru: 'дерево',
    wrongUz: ['gul', 'o‘t', 'tosh'],
    wrongRu: ['цветок', 'трава', 'камень'],
  },
  {
    en: 'fish',
    uz: 'baliq',
    ru: 'рыба',
    wrongUz: ['qush', 'sichqon', 'ilon'],
    wrongRu: ['птица', 'мышь', 'змея'],
  },
  {
    en: 'bird',
    uz: 'qush',
    ru: 'птица',
    wrongUz: ['baliq', 'ot', 'quyon'],
    wrongRu: ['рыба', 'лошадь', 'заяц'],
  },
  {
    en: 'moon',
    uz: 'oy',
    ru: 'луна',
    wrongUz: ['quyosh', 'yulduz', 'osmon'],
    wrongRu: ['солнце', 'звезда', 'небо'],
  },
  {
    en: 'doctor',
    uz: 'shifokor',
    ru: 'врач',
    wrongUz: ['o‘qituvchi', 'haydovchi', 'oshpaz'],
    wrongRu: ['учитель', 'водитель', 'повар'],
  },
  {
    en: 'green',
    uz: 'yashil',
    ru: 'зелёный',
    wrongUz: ['qizil', 'oq', 'qora'],
    wrongRu: ['красный', 'белый', 'чёрный'],
  },
  {
    en: 'small',
    uz: 'kichik',
    ru: 'маленький',
    wrongUz: ['katta', 'baland', 'keng'],
    wrongRu: ['большой', 'высокий', 'широкий'],
  },
  {
    en: 'run',
    uz: 'yugurmoq',
    ru: 'бежать',
    wrongUz: ['yurmoq', 'o‘tirmoq', 'uxlamoq'],
    wrongRu: ['идти', 'сидеть', 'спать'],
  },
  {
    en: 'summer',
    uz: 'yoz',
    ru: 'лето',
    wrongUz: ['qish', 'kuz', 'bahor'],
    wrongRu: ['зима', 'осень', 'весна'],
  },
  {
    en: 'father',
    uz: 'ota',
    ru: 'отец',
    wrongUz: ['ona', 'aka', 'amaki'],
    wrongRu: ['мать', 'брат', 'дядя'],
  },
  {
    en: 'ball',
    uz: 'to‘p',
    ru: 'мяч',
    wrongUz: ['qalam', 'sumka', 'kitob'],
    wrongRu: ['ручка', 'сумка', 'книга'],
  },
];

export const MORE_GRAMMAR: [string, string, string, string, string][] = [
  ['He ___ a doctor.', 'is', 'are', 'am', 'be'],
  ['I ___ from Uzbekistan.', 'am', 'is', 'are', 'be'],
  ['___ you like tea?', 'Do', 'Does', 'Are', 'Is'],
  ['She has ___ apple.', 'an', 'a', 'the', 'two'],
  ['They ___ yesterday.', 'came', 'come', 'comes', 'coming'],
  ['My sister is ___ than me.', 'older', 'old', 'oldest', 'more old'],
  ['We ___ TV now.', 'are watching', 'watch', 'watched', 'watches'],
  ['This is ___ best film I have seen.', 'the', 'a', 'an', 'no article'],
  ['I have ___ money.', 'no', 'not', 'none of', 'any not'],
  ['He can ___ very fast.', 'run', 'runs', 'running', 'to running'],
  ['There ___ a cat under the table.', 'is', 'are', 'be', 'were'],
  ['She ___ her homework last night.', 'did', 'does', 'do', 'doing'],
  ['What time ___ the lesson start?', 'does', 'do', 'is', 'are'],
  ['I am interested ___ music.', 'in', 'on', 'at', 'of'],
  ['He lives ___ London.', 'in', 'on', 'at', 'to'],
  ['We met ___ Monday.', 'on', 'in', 'at', 'by'],
  ['How ___ apples do you want?', 'many', 'much', 'a lot', 'few of'],
  ['How ___ water do you drink?', 'much', 'many', 'few', 'a'],
  ['If I ___ rich, I would travel.', 'were', 'am', 'will be', 'be'],
  ['She is good ___ maths.', 'at', 'in', 'on', 'for'],
  ['I ___ never been to Paris.', 'have', 'has', 'am', 'did'],
  ['The book ___ by a famous writer.', 'was written', 'wrote', 'is write', 'writing'],
  ['The opposite of “hot” is…', 'cold', 'warm', 'wet', 'heavy'],
  ['Plural of “child” is…', 'children', 'childs', 'childes', 'childen'],
  ['Past tense of “go” is…', 'went', 'goed', 'gone', 'going'],
  ['She ___ to music every evening.', 'listens', 'listen', 'listening', 'listened to'],
  ['I ___ my phone. Can you help?', 'have lost', 'losing', 'loses', 'am lose'],
  ['It is ___ interesting book.', 'an', 'a', 'the', 'some'],
  ['They ___ here since morning.', 'have been', 'are', 'was', 'be'],
  ['Don’t ___ late!', 'be', 'are', 'is', 'being'],
  ['He asked me ___ I was from.', 'where', 'what', 'which', 'who'],
  ['Neither of them ___ ready.', 'is', 'are', 'be', 'were'],
];

/** Language-neutral arithmetic: every language gets the same extra items. */
export function moreLogic(): { text: string; options: [string, string, string, string] }[] {
  const out: { text: string; options: [string, string, string, string] }[] = [];
  const opts = (c: number, step = 1): [string, string, string, string] => [
    String(c),
    String(c + 2 * step),
    String(c - 3 * step),
    String(c + 10 * step),
  ];
  for (const [a, b] of [
    [13, 14],
    [24, 17],
    [35, 28],
    [46, 19],
    [52, 37],
    [63, 29],
    [71, 18],
    [84, 36],
  ] as const) {
    out.push({ text: `${a} + ${b} = ?`, options: opts(a + b) });
  }
  for (const [a, b] of [
    [91, 34],
    [80, 47],
    [75, 29],
    [64, 38],
    [100, 56],
    [93, 17],
    [58, 19],
    [82, 45],
  ] as const) {
    out.push({ text: `${a} − ${b} = ?`, options: opts(a - b) });
  }
  for (const [a, b] of [
    [6, 7],
    [8, 8],
    [9, 7],
    [12, 6],
    [13, 5],
    [15, 4],
    [11, 11],
    [14, 3],
    [8, 12],
    [7, 7],
  ] as const) {
    out.push({ text: `${a} × ${b} = ?`, options: opts(a * b) });
  }
  for (const [q, b] of [
    [8, 6],
    [9, 7],
    [12, 5],
    [7, 11],
    [6, 13],
    [4, 15],
  ] as const) {
    out.push({ text: `${q * b} ÷ ${b} = ?`, options: opts(q) });
  }
  for (const [start, step] of [
    [4, 4],
    [7, 3],
    [20, 5],
    [1, 9],
    [6, 8],
    [11, 2],
    [30, 10],
    [9, 6],
    [2, 7],
    [15, 4],
  ] as const) {
    const seq = [0, 1, 2, 3].map((i) => start + step * i);
    const next = start + step * 4;
    out.push({
      text: `${seq.join(', ')}, ?`,
      options: [String(next), String(next + 1), String(next - 2), String(next + step)],
    });
  }
  return out;
}

export function moreBlitz(): SeedBlitz[] {
  const items: SeedBlitz[] = [];
  for (const f of MORE_GENERAL) {
    for (const lang of ['uz', 'ru', 'en'] as const) {
      const [text, ...options] = f[lang];
      items.push({ category: 'general', lang, text, options: options as SeedBlitz['options'] });
    }
  }
  for (const w of MORE_WORDS) {
    items.push({
      category: 'english',
      level: 'A1',
      lang: 'uz',
      text: `“${w.en}” so‘zining tarjimasi qaysi?`,
      options: [w.uz, ...w.wrongUz] as SeedBlitz['options'],
    });
    items.push({
      category: 'english',
      level: 'A1',
      lang: 'ru',
      text: `Как переводится «${w.en}»?`,
      options: [w.ru, ...w.wrongRu] as SeedBlitz['options'],
    });
  }
  for (const [text, ...options] of MORE_GRAMMAR) {
    items.push({
      category: 'english',
      level: 'A2',
      lang: 'en',
      text,
      options: options as SeedBlitz['options'],
    });
  }
  for (const l of moreLogic()) {
    for (const lang of ['uz', 'ru', 'en'] as const) {
      items.push({ category: 'logic', lang, text: l.text, options: l.options });
    }
  }
  return items;
}
