# TZ 3.0 — Davra: ijtimoiy gaming platformasi (yakuniy versiya)

Sana: 2026-yil 7-dekabr

> **Nomlash qoidasi:** platforma nomi — **Davra** (repo: `davra`). TZ ichida "DAVRA" deb atalgan real-time xona o‘yini nomlar to‘qnashmasligi uchun **"Jonli xona"** deb ataladi (kodda: `live_room`).

## 0. Ikki versiya tahlili va yakuniy qaror

TZ 3.0 Gemini versiyasining o‘sish mexanikasini (guest-first, Sirli maktublar, `startgroup`, majburiy obuna) ChatGPT versiyasining tizimli poydevori (ko‘p homiyli arxitektura, voucher nazorati, audit, huquqiy talablar) bilan birlashtiradi. Har ikkisidagi xatolar tuzatilgan. Hech bir modul “2-bosqich”ga qoldirilmaydi: hammasi bitta ishga tushirishga kiradi.

| Mezon | ChatGPT (txt) | Gemini (md) | TZ 3.0 qarori |
| --- | --- | --- | --- |
| Kirish to‘sig‘i | Web’da ham Telegram login — Instagram trafigi yo‘qoladi | Faqat ism kiritish (guest) | Guest-first; Telegram faqat sovrin olish va sinxronizatsiya uchun |
| Viral mexanika | Faqat natija kartasi va referral | BIZ podiumi, Sirli maktublar, guruh chellenji, qulflangan shablonlar | Gemini mexanikasi + Archa saboqlari + 8 ta o‘lchanadigan viral halqa |
| Qaytish (retention) | XP, reyting, kunlik topshiriq | Sirli maktublar, mavsumiy skinlar | Ikkalasi + streak, haftalik liga, yillik mavsum kalendari |
| Daromad | Kampaniyalar, reklama joylari, vazifalar | Majburiy obuna, broadcast, unlock, voucher | Ikkalasi birga: 10 ta reklama formati |
| Homiy kabineti | Bor (aralash model) | Keyinga qoldirilgan | Ishga tushirishda bor |
| Real-time DAVRA | Birinchi relizda | Keyinga qoldirilgan | Ishga tushirishda bor |
| Admin rollari | 8 ta | 3 ta | 5 ta ichki rol + homiy foydalanuvchisi |
| Huquq va xavfsizlik | Kuchli | Qisqa | ChatGPT asosida, 2026-yilgi qonun o‘zgarishlari bilan |
| Muddat | Ko‘rsatilmagan | 3–4 hafta (to‘liq hajmga real emas) | Taxminan 12 hafta, parallel jamoalar |

### Topilgan xatolar va tuzatishlar

1. **Majburiy obuna o‘yindan oldin (Gemini).** Do‘sti yuborgan havola bilan kelgan odam birinchi savolgacha to‘siqqa urilsa, viral halqa shu yerda uziladi. Tuzatish: to‘siq faqat birinchi tajribadan keyin, odam o‘z testini yaratmoqchi bo‘lganda qo‘yiladi (bo‘lim 5.1). Archa.site aynan shu tartibda ishlaydi.
2. **Anonim maktublarda moderatsiya yo‘q (Gemini).** Anonim xabar ilovalari haqorat va bullying tufayli tez-tez yopilgan. Auditoriyada maktab o‘quvchilari ham bo‘ladi. Tuzatish: so‘z filtri, shikoyat, bloklash, yosh bo‘yicha cheklov (bo‘lim 7).
3. **Guest foydalanuvchi sovrin oladi (Gemini).** Cookie’ni tozalab cheksiz akkaunt ochish mumkin. Tuzatish: sovrin va voucher faqat Telegram bilan tasdiqlangan profilga beriladi.
4. **Obuna faqat bir marta tekshiriladi (Gemini).** Homiy obuna bo‘lib darhol chiqib ketganlar uchun ham to‘laydi. Tuzatish: 24 soat va 7 kundan keyin qayta tekshirish, homiyga “sof obunachi” hisoboti.
5. **Guruh xabarini jonli yangilash (Gemini).** Telegram bitta guruhga daqiqasiga 20 tadan ortiq xabar/tahrirga yo‘l qo‘ymaydi. Tuzatish: guruhdagi reyting xabari 30 soniyada ko‘pi bilan bir marta tahrirlanadi.
6. **Coin valyutasi (ChatGPT).** Daromad bermaydi, lekin hisob-kitob, anti-fraud va huquqiy savollarni ko‘paytiradi. Olib tashlandi: kosmetika daraja (XP) va homiy vazifasi orqali ochiladi.
7. **Web’da Telegram login majburiy (ChatGPT).** Instagram’dan keladigan trafikning katta qismi login oynasida yo‘qoladi. Tuzatish: guest-first.
8. **Ma’lumotlarni lokalizatsiya qilish (ikkalasi ham hisobga olmagan).** 2026-yil mart o‘zgarishlaridan keyin talab qisqargan, lekin huquqshunos tasdig‘i kerak (bo‘lim 10).
9. **Muddat (Gemini).** 3–4 hafta faqat BIZ + bot uchun real. To‘liq hajm parallel ishlaydigan jamoa bilan taxminan 12 hafta (bo‘lim 12).

### Bozordagi isbot: Archa.site (2026-yil dekabr)

[Archa.site](https://archa.site/) — TZ 3.0 dagi BIZ + Sirli maktublar + tabriknoma konsepsiyasining Yangi yil uchun qilingan va O‘zbekistonda ishlayotgan versiyasi. 7-dekabr holatiga ko‘ra sahifada 3 280 873 o‘yinchi va Instagram’dan kelgan 1 299 065 kishi ko‘rsatilgan (taxminan 40%); “Hududlar archasi”da 930 074 “chiroq” yongan. Bu guest-first Web va Instagram Story oqimi to‘g‘ri tanlov ekanini tasdiqlaydi. Archa — to‘g‘ridan-to‘g‘ri raqobatchi: Yangi yil mavsumini u egallagan, shuning uchun bizning birinchi to‘lqin Navro‘zga mo‘ljallanadi.

| Archa’da ko‘rilgan mexanika | TZ 3.0 ga ta’siri |
| --- | --- |
| Muallif savol tanlamaydi: tizim 10 ta tayyor savol beradi (2 ta mavsumiy + 8 ta kundalik bo‘limlardan), muallif o‘zi haqida emoji-variant bilan javob beradi; “Boshqa savol” tugmasi; 10 / 15 / 20 yoki 10–30 tanlov | BIZ yaratish shu modelga o‘tkazildi (4.1) |
| Har javobda archaga o‘yinchoq qo‘shiladi — yaratish jarayonining o‘zi o‘yin | Har bir mavsumiy skin “javob = vizual element” qoidasiga amal qiladi |
| Savollar o‘lchanadi: do‘stlar 33–60% topa oladigan savollar qoladi; \~16 000 javob tahlilidan keyin oddiy taxmindan yaxshi topilmaydigan savollar olib tashlangan | Savol sifati metrikasi va avtomatik “nafaqaga chiqarish” qo‘shildi (4.1, 11) |
| Archa darajalari: 3 do‘st — Kumush, 10 — Oltin, 25 — Olmos; yopiq uslublar do‘st chaqirib ochiladi | Do‘stlar soniga bog‘liq daraja tizimi qo‘shildi (2.3) |
| “Viloyatlar bellashuvi”: har bir archa va o‘yin o‘z viloyatiga chiroq yoqadi (14 viloyat + xorij) | Hududlar reytingi qo‘shildi; homiy uchun hududiy brendlash formati (2.1, 5) |
| Ulashishda birinchi tugma — Instagram Story; rasmda “havola shu yerda” joyi, havola avtomatik nusxalanadi | Story oqimi shu tartibda (2.2) |
| Telegram Story’da bosiladigan havola stikeri faqat Premium foydalanuvchiga ishlaydi; qolganlarga havola matnda beriladi | Story kodida ikki holat ajratildi (2.2) |
| Bot foydalanuvchi kanaliga admin bo‘lib archani joylaydi va post o‘zi yangilanadi | “Kanalimga joylash” halqasi qo‘shildi (2.1) |
| Guruhda o‘ynash `startgroup` orqali; guruh o‘yini savollari keyin asosiy bazaga qo‘shilgan | Guruh chellenji tasdiqlandi (4.5) |
| Maktublar 1-yanvar 00:00 da ochiladi; ungacha har kuni bittadan so‘z ochilib, “kim yozganini top” o‘yini bo‘ladi | Kunlik so‘z ochilishi qo‘shildi (4.2) |
| Maktubda qo‘pol so‘z bloklanadi; shikoyat tushgan muallif maktub yoza olmaydi | 7.1 dagi moderatsiya modeli tasdiqlandi |
| “Archa 2026 — yiling qanday o‘tdi” mini-filmi 28-dekabrda ochiladi | “Mavsum yakuni” filmi qo‘shildi (2.3) |
| Majburiy obuna admin yoqqanda faqat o‘z archasini yaratishdan oldin; do‘st archasida o‘ynashda hech qachon; tekshiruv xato bersa, o‘tkazib yuboriladi | Gate joyi shunga moslandi (5.1) |
| Web’da Instagram follow so‘raladi (tekshirib bo‘lmaydi, bir marta) | Web uchun ixtiyoriy Instagram follow taklifi (5.1) |
| Reklama tarmog‘i (Monetag) faqat Web’da, Telegram ichida yo‘q; tashrif buyuruvchilarning bir qismi reklamasiz nazorat guruhida qoladi | Web reklama tarmog‘i 9-format sifatida qo‘shildi; reklamaning o‘sishga ta’siri nazorat guruhi bilan o‘lchanadi (5, 11) |
| Bitta qurilmadan bir archada ko‘p o‘ynalsa, Telegram orqali kirish talab qilinadi | Anti-fraud qoidasi qo‘shildi (7.5) |
| Archa uslublar va qo‘shimcha urinishni pulga sotadi (5 000–7 000 so‘m) | Olinmaydi: bizda bular faqat do‘st taklifi yoki homiy vazifasi orqali ochiladi |
| Kod izohlariga ko‘ra, mahsulot har kuni o‘lchanib yangilanadi (savollar, narx tajribalari, xatolar tuzatilishi) | Ishga tushirishdan keyin kunlik o‘lchash va reliz ritmi (12.3) |

Asosiy saboq: Archa bitta mexanikani juda puxta va tez qilib, bitta mavsumda yutdi. TZ 3.0 hajmi o‘zgarmaydi, lekin har mavsumda bosh sahifada bitta “qahramon” mexanika turadi, qolganlari ikkinchi qatorda.

## 1. Konsepsiya va qat’iy tamoyillar

Platforma — do‘stlar va Telegram guruhlari uchun yil davomida ishlaydigan ijtimoiy o‘yinlar va bilim/til musobaqalari. U foydalanuvchi uchun 100% bepul. Butun daromad homiylar va reklama beruvchilardan keladi.

**Loyiha turi:** Guest-first Web App + Telegram Mini App + Telegram Bot, bitta backend. **Bozor:** O‘zbekiston; interfeys o‘zbek (lotin), rus va ingliz tillarida ishga tushadi. **Mahsulot formulasi:** foydalanuvchi o‘zi haqida nimadir yaratadi → do‘stlariga yuboradi → do‘stlar javob berib, o‘zlari ham yaratadi → natija har hafta yangilanib, odamni qaytaradi → bu oqim homiylarga sotiladi.

### O‘zgarmas qoidalar

- Foydalanuvchidan hech qanday to‘lov olinmaydi: obuna, premium, ichki valyuta xaridi, Telegram Stars to‘lovi bo‘lmaydi.
- Pul tikish, depozit, stavka, pul yutug‘i va uni naqdlashtirish bo‘lmaydi.
- Sovrin yutish uchun xarid yoki to‘lov hech qachon shart qilinmaydi.
- Birinchi tajriba to‘siqsiz: do‘sti havolasi bilan kelgan odam hech qanday obuna yoki login so‘rovisiz birinchi o‘yinini o‘ynaydi.
- Foydalanuvchi shaxsiy ma’lumotlari homiyga berilmaydi; homiy faqat agregat hisobot ko‘radi.
- Qimor, stavka, 18+, kredit-mikroqarz, shubhali moliyaviy va siyosiy reklama qabul qilinmaydi.
- Tizim bitta homiyga bog‘lanmaydi. Sellzen.uz — birinchi homiy, lekin kodning hech bir qismi faqat Sellzen uchun yozilmaydi.
- Yangi o‘yin, homiy, sovrin turi yoki mavsumiy skin qo‘shish kod o‘zgartirishni talab qilmaydi: admin paneldan qo‘shiladi.

### Daromad manbalari

Daromad faqat o‘nta reklama va homiylik formatidan keladi (batafsil bo‘lim 5): kanalga obuna, bot xabari, homiy orqali qulf ochish, o‘yin ichidagi reklama joylari, brendli test va turnirlar, brendli mavsumiy skinlar, natija kartasidagi brend, viloyat homiyligi, sovrinli kampaniyalar va Web’dagi reklama tarmog‘i. Platforma xarajati sovrinlarga ketmaydi: sovrinni homiy o‘z mahsuloti (voucher, promo-kod) bilan beradi.

## 2. O‘sish dvigateli

O‘sish reklamaga emas, sakkizta viral halqaga tayanadi; har biri alohida o‘lchanadi va K-faktorga qo‘shiladi. Maqsad: ishga tushirishdan keyingi 8 haftada umumiy K-faktor ≥ 0,8, eng kuchli halqa (BIZ) uchun ≥ 1,2.

### 2.1. Viral halqalar

| Halqa | Kim boshlaydi | Do‘st nima qiladi | Qaytish sababi | Asosiy metrika |
| --- | --- | --- | --- | --- |
| BIZ testi | Muallif 1 daqiqada o‘zi haqida 10 savolga javob beradi | Javob beradi → pog‘onadagi o‘rnini ko‘radi → “O‘zingnikini yarat” | Har yangi javobda bildirishnoma, daraja ko‘tarilishi | Javob beruvchidan yaratuvchiga konversiya |
| Sirli maktublar | Muallif “menga maktub yoz” havolasini Story’ga qo‘yadi | Maktub yozadi → o‘z havolasini oladi | Har kuni bitta so‘z ochiladi, mavsum sanasida hammasi | Story’dan kelgan yozuvchilar soni |
| Kanalimga joylash | Muallif botni o‘z Telegram kanaliga admin qiladi | Kanal obunachisi o‘ynaydi, reyting postda yangilanadi | Post o‘zi yangilanib turadi | Kanal postidan kelgan o‘yinchilar |
| Guruh chellenji | Bot `startgroup` orqali guruhga qo‘shiladi | Guruhdagi umumiy kartadan o‘ynaydi | Guruh reytingi har kuni yangilanadi | Guruhdagi faol a’zo ulushi |
| Viloyatlar bellashuvi | Har bir yaratilgan test va o‘yin o‘z viloyatiga ball qo‘shadi | Viloyatini tanlaydi va “o‘z viloyati uchun” o‘ynaydi | Viloyatlar reytingi jonli yangilanadi | Viloyat tanlagan foydalanuvchilar ulushi |
| Asinxron duel | Natijasini do‘stiga “yutib ko‘r” deb yuboradi | Xuddi shu savollarga o‘ynaydi | Revansh taklifi | Duel qabul qilish darajasi |
| Tabriknoma / natija kartasi | Bayramda karta yasaydi | Kartani ko‘radi → “O‘zingnikini yasa” | Mavsumiy kalendar | Kartadan kelgan yangi foydalanuvchilar |
| Referral unlock | Qulflangan uslub, shablon yoki qo‘shimcha urinish uchun do‘st chaqiradi | Kirib, birinchi o‘yinni o‘ynaydi | Ochilgan bonus | Tasdiqlangan referral soni |

### 2.2. Viral oqim qoidalari

- Har bir natija ekranida bitta asosiy tugma bor. Yaratilgandan keyingi birinchi ekran: “3 do‘st o‘ynasa — Kumush daraja” va 1-2-3 progress nuqtalari, birinchi tugma — Instagram Story, ikkinchisi — “Boshqa joyga yuborish”.
- Har bir ulashiladigan obyekt (test, maktub qutisi, duel, karta) o‘z `startapp` va web havolasiga ega; havolada `ref` (kim ulashgan) va `src` (Telegram, Instagram, guruh, kanal) yoziladi.
- Story rasmi serverda 1080×1920 PNG sifatida yaratiladi; unda “havola shu yerda” ramkasi bor. Story tugmasi bosilganda havola avtomatik buferga nusxalanadi va 3 soniyalik ko‘rsatma havola stikerini qo‘yishni o‘rgatadi.
- Telegram Mini App ichida `shareToStory` ishlatiladi: Telegram Premium foydalanuvchiga bosiladigan havola stikeri qo‘shiladi, boshqalarga havola Story matnida beriladi.
- Havola preview’si uchun 1200×630 rasm; Web Share API bo‘lmasa, “havola nusxalandi” xabari.
- Bosh sahifada ijtimoiy isbot hisoblagichlari: “X kishi o‘ynadi”, “Y kishi Instagram’dan keldi”, oxirgi o‘ynaganlar lentasi.
- Katta bosqichlar (1 mln, 3 mln o‘yinchi) bayram qilinadi: aynan o‘sha o‘yinchiga maxsus Story kartasi.
- Ochilish vaqti 3G ulanishda 2 soniyadan oshmaydi; Instagram va Telegram ichki brauzerlarida sinovdan o‘tkaziladi.

### 2.3. Qaytish (retention) mexanikasi

- **Do‘stlar soniga bog‘liq darajalar:** har bir test, maktub qutisi va karta 3 do‘stda Kumush, 10 da Oltin, 25 da Olmos darajaga chiqadi; har daraja vizualni boyitadi va yangi uslubni ochadi. “Yana k ta do‘st → keyingi daraja” doim ko‘rinadi.
- **Kunlik chellenj:** har kuni yangi 5 savollik BLITZ va bitta SO‘Z TOP jumbog‘i, hamma uchun bir xil.
- **Streak:** ketma-ket kunlar soni; 3, 7, 30 kunda kosmetik mukofot. Haftasiga bir marta “muzlatish” bepul.
- **Haftalik liga:** 30 kishilik guruhlar, XP bo‘yicha; yuqori 5 tasi keyingi ligaga ko‘tariladi. Homiy ligani brendlashi mumkin.
- **Viloyatlar bellashuvi:** 14 viloyat + xorij; har mavsum yakunida g‘olib viloyat e’lon qilinadi.
- **Mavsum yakuni filmi:** mavsum oxirida har bir foydalanuvchiga shaxsiy mini-film: nechta do‘st o‘ynadi, kim eng yaxshi biladi, nechta maktub keldi. Story uchun tayyor; yil oxirida “Yiling qanday o‘tdi” versiyasi.
- **Mavsumiy kalendar:** admin paneldan oldindan rejalashtiriladi va avtomatik yoqiladi — Yangi yil, Navro‘z (21-mart), Ramazon va Hayit (sanalar har yili belgilanadi), imtihon va bitiruv mavsumi (may–iyul), 1-sentabr, Ustoz va murabbiylar kuni (1-oktabr), tug‘ilgan kun shabloni (doimiy). Har mavsumda bosh sahifada bitta “qahramon” mexanika turadi.
- **Sirli maktublar:** kunlik so‘z ochilishi bilan foydalanuvchini har kuni qaytaradi.
- **Bildirishnomalar:** faqat foydali voqea bo‘yicha (yangi javob, yangi daraja, maktubdan so‘z ochildi, duelga chaqiruv, streak yonmoqda); xizmat xabarlari kuniga ko‘pi bilan 2 ta.

**Viral halqa (sxema matn ko‘rinishida):**

1. Yaratadi — test, maktub qutisi, karta yoki duel.
2. Ulashadi — Story, chat, guruh; havola + ref kodi.
3. Do‘st o‘ynaydi — loginsiz, gate yo‘q, 30 soniyada. (Eng nozik nuqta.)
4. Do‘st yaratadi — yaratish ekrani, savollar tayyor → 1-qadamga qaytadi (do‘st endi muallif).

- Qaytish (maktublar ochiladi, streak, haftalik liga, kunlik chellenj, mavsumiy skinlar) → 1-qadamga olib keladi.
- Daromad (kanal gate, homiy unlock, reklama joyi, natija kartasi brendi, haftalik broadcast) → faqat 3-qadamdan keyin.

Halqaning eng nozik nuqtasi — 3-qadam: do‘st birinchi o‘yinigacha hech qanday to‘siq ko‘rmaydi; daromad formatlari faqat undan keyin ishga tushadi.

## 3. Platforma va identifikatsiya

Uchta kirish nuqtasi bitta backend va bitta foydalanuvchi profiliga ulanadi. Web App guest rejimida ochiladi, Mini App Telegram orqali avtomatik tanishadi, bot esa tarqatish va yetkazish kanali.

### 3.1. Guest-first Web App

- Kirish: faqat ism (va ixtiyoriy avatar). Login, parol, telefon so‘ralmaydi.
- Brauzerda imzolangan `guest_token` yaratiladi (httpOnly cookie + localStorage zaxira). Instagram ichki brauzeri ma’lumotni o‘chirib yuborishi mumkinligi uchun guest profilga 6 belgili “tiklash kodi” ham ko‘rsatiladi.
- Guest qila oladi: test yaratish va javob berish, maktub yozish va olish, karta yasash, BLITZ/SO‘Z TOP, duel, reyting.
- Guest qila olmaydi: sovrin va voucher olish, homiy vazifasi uchun mukofot, haftalik ligada sovrinli o‘rin. Buning uchun “Telegramni ulash” tugmasi (Telegram Login Widget yoki bot orqali deep-link) bosiladi.
- Ulashda guest profil Telegram profili bilan birlashtiriladi: testlar, maktublar, XP, streak ko‘chadi; ikkala profilda ma’lumot bo‘lsa, eng kattasi saqlanadi.
- Web foydalanuvchilariga majburiy Telegram obunasi qo‘yilmaydi; o‘rniga homiy banneri, homiy sahifasiga o‘tish yoki “Telegramda davom et” taklifi ko‘rsatiladi.

### 3.2. Telegram Mini App

- `initData` faqat serverda HMAC-SHA256 bilan tekshiriladi; clientdan kelgan Telegram ID’ga ishonilmaydi. `auth_date` 24 soatdan eski bo‘lsa rad etiladi.
- `startapp` parametri aniq obyektga olib boradi: `t_<id>` test, `l_<id>` maktub qutisi, `d_<id>` duel, `g_<id>` guruh chellenji, `p_<id>` sovrin sahifasi; `ref` va `src` ham kodlanadi (64 belgi chegarasi hisobga olinadi).
- `chat_type` va `chat_instance` mavjud bo‘lsa, guruh konteksti yoziladi — bu guruh xabarlarini o‘qish huquqini anglatmaydi.
- Telegram mavzusi (yorug‘/qorong‘i), `BackButton`, `HapticFeedback`, `shareToStory`, `switchInlineQuery` (chatga ulashish) ishlatiladi.

### 3.3. Telegram Bot

- `/start` bilan Mini App’ni ochadi; `startgroup` havolasi orqali guruhga qo‘shiladi.
- Guruhda privacy mode yoqiq qoladi: bot guruh xabarlarini o‘qimaydi, faqat o‘z kartasini yuboradi va tahrirlaydi.
- Inline rejim: istalgan chatda `@bot` yozib test, duel yoki kartani yuborish.
- Vazifalari: bildirishnomalar, voucher yetkazish, haftalik homiy xabari, kanal obunasini `getChatMember` bilan tekshirish (bot homiy kanalida admin bo‘lishi shart).
- Botni bloklagan foydalanuvchi (403 javob) avtomatik “botga yetib bo‘lmaydi” deb belgilanadi va xabar navbatidan chiqariladi.

### 3.4. Foydalanuvchi profili va holatlari

Profil: avatar, ism, til, XP, daraja, streak, liga, testlar, maktublar, kartalar, duel tarixi, yutuqlar, sovrin va voucherlar, homiy vazifalari, bildirishnoma va maxfiylik sozlamalari.

Holatlar: Active, Inactive (30 kun faolsiz), Bot unreachable, Suspicious, Restricted, Blocked, Deletion requested. Admin holatni o‘zgartirsa, audit jurnaliga yoziladi. Foydalanuvchi profilni o‘zi o‘chirish so‘rovini yubora oladi; 30 kun ichida shaxsiy ma’lumotlar o‘chiriladi, agregat statistika qoladi.

## 4. O‘yinlar va mexanikalar

Ishga tushirishda 11 ta o‘yin/mexanika tayyor bo‘ladi. Hammasi bitta Game Engine orqali ishlaydi: sessiya yaratish, natijani serverda tekshirish, XP berish, analitika. Har birini admin paneldan yoqish, o‘chirish va sozlash mumkin.

| O‘yin | Turi | Qayerda | Viral roli |
| --- | --- | --- | --- |
| BIZ | Do‘stlik testi | Web + Mini App | Asosiy o‘sish dvigateli |
| Sirli maktublar | Anonim/imzoli maktub | Web + Mini App | Story orqali tarqalish, haftalik qaytish |
| Karta konstruktori | Tabriknoma va natija kartasi | Web + Mini App | Bayram to‘lqinlari, homiy unlock |
| BLITZ QUIZ | 60 soniyalik bilim/til testi | Web + Mini App | Duel, kunlik chellenj |
| SO‘Z TOP | So‘z yasash / tarjima | Web + Mini App | Duel, kunlik jumboq |
| Asinxron duel | Bir xil savollarga ikki kishi | Web + Mini App | Do‘stni chaqirish |
| Guruh chellenji | Guruh uchun umumiy reyting | Telegram guruh + Mini App | Guruhga kirish |
| DAVRA | Real-time xona, 2–50 kishi | Mini App + Web | Jonli guruh o‘yini |
| REAKSIYA | Tezlik (ms) | Web + Mini App | Natija kartasi |
| MEMORY | Juftlik topish | Web + Mini App | Natija kartasi |
| TAXMIN | Voqea natijasini ball evaziga taxmin | Web + Mini App | Futbol va shou mavsumlarida tarqalish |

### 4.1. BIZ — do‘stlik testi

- Kirish: faqat ism. Keyin savollar soni tanlanadi — 10 (“tez, 1 daqiqa”), 15, 20 yoki 10–30 oralig‘ida o‘zi kiritadi.
- Muallif savol tanlamaydi va yozmaydi: tizim tayyor savollarni beradi, muallif o‘zi haqida 4 ta emoji-variantdan birini bosadi. Har savolda “Boshqa savol” tugmasi bor. O‘z savolini yozish — ixtiyoriy, ikkinchi darajali funksiya.
- Savollar to‘plami: 2 ta mavsumiy + 8 ta 6 ta kundalik bo‘limdan (xarakter, ovqat, odatlar, “agar…”, do‘stlar davrasi, maktab/ish). Shunday qilib, ikki test bir xil bo‘lmaydi. Mavsum almashganda faqat mavsumiy bo‘lim almashadi.
- Har bir javob mavsumiy skinga bitta vizual element qo‘shadi (archaga o‘yinchoq, Navro‘z dasturxoniga taom, va hokazo) — yaratishning o‘zi o‘yin bo‘ladi.
- Do‘st bitta urinishda javob beradi; uning belgisi har to‘g‘ri javobda bir pog‘ona ko‘tariladi, 10/10 eng tepaga chiqadi. Natija pog‘onali vizual va to‘liq reyting bilan ko‘rsatiladi.
- Javobdan keyin do‘stga darhol “endi sen ham yarat” ekrani chiqadi; yaratish 1 daqiqadan oshmaydi.
- **Savol sifati o‘lchanadi:** har bir savol uchun do‘stlar to‘g‘ri topish ulushi va “eng ko‘p tanlangan variantni bosish” bazaviy ko‘rsatkichi solishtiriladi. Maqsad oralig‘i 33–60%; do‘stlar bazaviy ko‘rsatkichdan yaxshi topmaydigan yoki 70% dan ortiq bir variant tanlanadigan savollar yangi testlarga berilmaydi (eski testlarda qoladi).
- Savollar kuzatiladigan narsalar haqida bo‘ladi (odat, xatti-harakat), javoblar teng taqsimlanadi; hissiy yoki shaxsiy-sirli savollar qo‘yilmaydi.
- Muallif har yangi javob haqida xabar oladi: Web’da “Telegram’da xabar olish” tugmasi orqali, Mini App’da avtomatik (kuniga ko‘pi bilan 5 ta, keyin jamlanadi).
- Ball serverda hisoblanadi; to‘g‘ri javoblar clientga yuborilmaydi. Muallif javoblarini o‘zgartirishi yoki testni o‘chirishi mumkin (ogohlantirish bilan).

### 4.2. Sirli maktublar

- Foydalanuvchi o‘z “maktub qutisi” havolasini oladi. Do‘stlar anonim yoki imzoli maktub yozadi (maksimal 500 belgi). Havola bilan kelgan odam darhol yozish ekraniga tushadi.
- Ochilish sharti foydalanuvchi tanlaydi: mavsum sanasida (masalan, Navro‘z 21-mart 00:00, Toshkent vaqti), har yakshanba 21:00 da, kamida 3 ta do‘st uning BIZ testini o‘ynagach yoki tug‘ilgan kunida.
- **Kunlik ishora:** ochilish sanasigacha har bir maktubdan har kuni bittadan so‘z ochiladi — “kim yozganini top” o‘yini. Bu foydalanuvchini har kuni qaytaradi.
- Anonimlik faqat qabul qiluvchiga nisbatan; tizim muallifni biladi va shikoyat bo‘lsa moderator ko‘radi.
- Qo‘pol so‘z bo‘lsa maktub yuborilmaydi va “boshqacha yozib ko‘r” deyiladi. Qabul qiluvchi maktubni qutidan olib tashlashi yoki shikoyat qilishi mumkin; shikoyat tasdiqlangan muallif maktub yozish huquqidan mahrum bo‘ladi.
- Qabul qiluvchi “faqat imzoli maktublar” rejimini yoqishi mumkin; 18 yoshgacha bo‘lganlar uchun filtrlangan rejim doim yoqiq.

### 4.3. Karta konstruktori

- Tabriknoma (ism + tilak) va natija kartasi shablonlari; har mavsumda 3–4 tasi bepul, qolganlari qulflangan.
- Qulf ochish: homiy kanaliga obuna, homiy sahifasiga o‘tish, 1 ta do‘stni taklif qilish yoki darajaga yetish. Pul bilan ochilmaydi.
- Homiy o‘z brendli shablonini buyurtma qilishi mumkin (bo‘lim 5).

### 4.4. BLITZ QUIZ va SO‘Z TOP

- BLITZ: 60 soniya, toifalar — umumiy bilim, ingliz tili, CEFR darajasi (A1–C1), IELTS lug‘ati, mantiq, rus tili. Ball = to‘g‘ri javob + tezlik bonusi.
- SO‘Z TOP: berilgan harflardan so‘z yasash yoki tarjimani topish (o‘zbek, rus, ingliz). Lug‘at bazasi admin paneldan yuklanadi.
- Har ikkisida asinxron duel: natija havolasi do‘stga boradi, u xuddi shu savollar to‘plamida o‘ynaydi, g‘olib aniqlanadi, revansh taklif qilinadi.
- Savollar bazasi: ishga tushirishda kamida 3 000 savol va 20 000 so‘z (o‘zbek, rus, ingliz).

### 4.5. Guruh chellenji

- Bot guruhga bitta karta yuboradi: o‘yin turi, muddat (masalan, 24 soat), “O‘ynash” tugmasi.
- A’zolar Mini App’da o‘ynaydi; guruhdagi kartadagi top-10 reyting 30 soniyada ko‘pi bilan bir marta tahrirlanadi.
- Muddat tugaganda bot yakuniy natijani yuboradi va keyingi chellenjni taklif qiladi.

### 4.6. DAVRA — real-time xona

- Xona egasi o‘yin turini (BLITZ, SO‘Z TOP, REAKSIYA) tanlaydi, kod/havola oladi, ishtirokchilar qo‘shiladi, egasi boshlaydi.
- Countdown, bir vaqtda savollar, jonli leaderboard, xonadan chiqib qayta kirish, xona 2 soat faolsiz bo‘lsa yopiladi.
- Maksimal ishtirokchi soni yuklama testidan keyin tasdiqlanadi (maqsad: bir xonada 50, bir vaqtda 1 000 xona).

### 4.7. REAKSIYA, MEMORY, TAXMIN

- REAKSIYA: signal paydo bo‘lgach bosish, vaqt millisekundda; 80 ms dan tez natijalar shubhali deb belgilanadi.
- MEMORY: juftliklarni topish, ball = vaqt + xatolar soni.
- TAXMIN: admin voqea yaratadi (masalan, futbol o‘yini natijasi), variantlar va muddat belgilanadi, natija admin tomonidan tasdiqlanadi, to‘g‘ri taxmin XP beradi. Pul va stavka yo‘q.

### 4.8. Game Engine va tashqi o‘yinlar

- Umumiy jarayon: backend foydalanuvchini aniqlaydi → sessiya va imzolangan token yaratiladi → o‘yin ishga tushadi → natija backend’ga yuboriladi → tekshiriladi → XP va reyting yangilanadi → analitika eventi yoziladi.
- Tashqi HTML5 o‘yinlar uchun SDK ishga tushirishda tayyor bo‘ladi: iframe sandbox, ruxsat etilgan domenlar, imzolangan score callback, idempotent qabul, litsenziya muddati va reklama huquqlari yozuvi.
- GAMEE yoki boshqa provayder o‘yinlari faqat tijoriy litsenziya imzolangandan keyin katalogga qo‘shiladi. Platforma ularsiz to‘liq ishlaydi: barcha 11 ta o‘yin o‘zimizniki.

## 5. Monetizatsiya va homiylar tizimi

Ishga tushirish kunidan o‘nta format ishlaydi: to‘qqiztasi homiyga to‘g‘ridan-to‘g‘ri sotiladi, bittasi (Web reklama tarmog‘i) bo‘sh joylarni avtomatik to‘ldiradi. Har biri admin paneldan narxlanadi, limitlanadi va homiyga alohida hisobot beradi. Narxlar TZ’da qotirilmaydi: admin paneldagi narx jadvalida turadi.

| Format | Qayerda | Narx modeli | Asosiy cheklov |
| --- | --- | --- | --- |
| Kanalga obuna (gate) | Mini App, o‘z testini yaratishdan oldin | Sof obunachi uchun (CPS) | Bir vaqtda ko‘pi bilan 2 kanal |
| Bot xabari (broadcast) | Bot shaxsiy chat | 1 000 yetkazilgan xabar uchun yoki qat’iy narx | Foydalanuvchiga haftasiga 1 ta |
| Homiy orqali qulf ochish | Uslub, shablon, qo‘shimcha urinish | Bajarilgan harakat uchun (CPA) | Har doim do‘st taklifi orqali bepul muqobil yo‘l bor |
| O‘yin ichidagi reklama joyi | Bosh sahifa, o‘yin boshi/oxiri, sovrinlar sahifasi | 1 000 ko‘rsatish uchun (CPM) | Sessiyada ko‘pi bilan 2 ta |
| Brendli test yoki turnir | BIZ, BLITZ, liga, DAVRA | Qat’iy narx | Qoidalar oldindan e’lon qilinadi |
| Brendli mavsumiy skin | BIZ va kartalar | Qat’iy narx (mavsumga) | Bir mavsumda 1 homiy |
| Natija kartasidagi brend | Ulashiladigan PNG | Qat’iy narx yoki CPM | Logo kartaning 10% dan oshmaydi |
| Viloyat homiyligi | Viloyatlar bellashuvi sahifasi va g‘olib viloyat e’loni | Qat’iy narx (viloyat yoki butun reyting) | Bir viloyatga bir mavsumda 1 homiy |
| Sovrinli kampaniya | Sovrinlar sahifasi, turnir | Kampaniya to‘lovi + homiy sovrinlari | Zaxira oldindan ajratiladi |
| Web reklama tarmog‘i | Faqat Web, Telegram ichida yo‘q | Tarmoq to‘laydi (CPM) | Faqat 3 lahzada: sahifa ochilganda, do‘st natijasini ko‘rgach, muallif o‘z testiga qaytganda; to‘g‘ridan-to‘g‘ri homiy bo‘lsa, u ustun |

### 5.1. Kanalga obuna (gate) — tuzatilgan model

- Gate faqat Mini App’da va faqat o‘z testi, maktub qutisi yoki kartasini **yaratishdan oldin** chiqadi — odam do‘stining testini o‘ynab, mahsulot qiymatini ko‘rgan paytda. Qulflangan bonus va qo‘shimcha urinish uchun ham ishlatilishi mumkin.
- Do‘stining testida o‘ynash, maktub yozish va natijani ko‘rish hech qachon gate bilan to‘silmaydi.
- Admin gate’ni kampaniya bo‘yicha yoqadi/o‘chiradi. Gate yoqiq bo‘lsa, “Bepul. Ro‘yxatdan o‘tish shart emas” yozuvi ko‘rsatiladi; o‘chiq bo‘lsa, “Obuna ham, ro‘yxatdan o‘tish ham shart emas”.
- Bir vaqtda ko‘pi bilan 2 kanal; “Tekshirish” tugmasi `getChatMember` chaqiradi, natija Redis’da 30 daqiqa saqlanadi. Yopiq kanal bo‘lsa, “qo‘shilish so‘rovi yuborildi” holati ham qabul qilinadi.
- Tekshiruvning o‘zi xato bersa (Telegram javob bermasa), foydalanuvchi o‘tkazib yuboriladi — texnik nosozlik o‘sishni to‘xtatmaydi.
- Qayta tekshirish: obunadan 24 soat va 7 kun keyin fon navbatida; chiqib ketganlar homiy hisobotida alohida ko‘rsatiladi. Homiy faqat 7 kun saqlangan obunachi uchun to‘laydi (shartnomada belgilanadi).
- Buyurtma limiti to‘lganda yoki muddat tugaganda kanal avtomatik o‘chiriladi.
- Gate’dan keyin yaratishni tashlab ketganlar 20% dan oshsa, tizim adminga ogohlantirish yuboradi.
- Web foydalanuvchiga Telegram gate yo‘q. O‘rniga bir marta ixtiyoriy “Instagram’da kuzatib boring” taklifi chiqishi mumkin (homiy yoki platforma akkaunti); uni tekshirib bo‘lmagani uchun “Davom etish” tugmasi taklif bosilgandan keyin chiqadi va mukofot bilan bog‘lanmaydi.

### 5.2. Bot xabari (broadcast)

- Segmentlar: til, hudud (foydalanuvchi tanlagan), faollik (oxirgi 7/30 kun), qiziqish (o‘ynagan o‘yin turlari), yosh guruhi (agar foydalanuvchi ko‘rsatgan bo‘lsa).
- Foydalanuvchiga haftasiga ko‘pi bilan 1 ta reklama xabari; har xabarda “reklama xabarlarini o‘chirish” tugmasi.
- Tezlik: Telegram bepul rejimda soniyasiga taxminan 30 ta xabar ruxsat beradi; tizim 25 xabar/soniya bilan yuboradi (2 mln bazaga taxminan 22 soat). 429 javobida `retry_after` hurmat qilinadi.
- Shoshilinch kampaniyalar uchun Telegram’ning pullik broadcast rejimi ulanadi: soniyasiga 1 000 tagacha xabar, ortiqcha har xabar uchun 0,1 Star bot balansidan olinadi. Bu xarajat homiy narxiga qo‘shiladi; foydalanuvchiga ta’sir qilmaydi.
- Hisobot: navbatga qo‘yilgan, yetkazilgan, bloklangan (403), xato, havolaga bosilgan, obunani o‘chirgan.

### 5.3. Homiylar bilan ishlash (aralash model)

1. Homiy veb-forma orqali ariza yuboradi yoki admin uni o‘zi yaratadi.
2. Admin tekshiradi (taqiqlangan toifa emasligi, yuridik ma’lumotlar) va tasdiqlaydi.
3. Homiyga kabinet ochiladi (bir nechta xodim, rollar bilan).
4. Homiy kabinetda kampaniya buyurtmasini yaratadi: format, muddat, auditoriya, budjet, kreativlar.
5. Tizim narxni narx jadvalidan hisoblaydi; admin narx, muddat va kreativni tasdiqlaydi yoki izoh bilan qaytaradi.
6. Hisob-faktura chiqadi; to‘lov admin tomonidan belgilangach yoki oldindan to‘lov sharti bajarilgach kampaniya ishga tushadi.
7. Natijalar real vaqtda kabinetda ko‘rinadi; yakunda PDF/Excel hisobot.

Homiy faqat o‘z kampaniyalari va agregat ko‘rsatkichlarni ko‘radi; shaxsiy ma’lumot, boshqa homiylar va global sozlamalar unga yopiq.

### 5.4. Homiy profili

Kompaniya nomi, logotip, sayt, Telegram va Instagram, kontakt shaxs, telefon, email, yuridik ma’lumotlar (STIR, bank rekvizitlari), shartnoma fayli va muddati, to‘lov shartlari, holat, kampaniyalar tarixi, ajratilgan sovrinlar, to‘lovlar va qarzdorlik.

### 5.5. Kreativ va reklama qoidalari

- Har bir kreativ admin moderatsiyasidan o‘tadi; taqiqlangan toifalar ro‘yxati bo‘lim 1 da.
- Reklama aniq belgilanadi (“Reklama” yoki “Homiy” yorlig‘i).
- Instagram’ga follow qilish vazifasi faqat ixtiyoriy bonus: uni avtomatik tekshirib bo‘lmaydi, shuning uchun mukofot bilan bog‘lanmaydi.

## 6. Sovrinlar va voucherlar

Sovrinlarni homiylar o‘z mahsuloti bilan beradi; platforma faqat zaxira, taqsimot va yetkazishni boshqaradi. Har bir sovrin bitta homiyga bog‘lanadi va faqat Telegram bilan tasdiqlangan foydalanuvchiga beriladi.

### 6.1. Sovrin turlari

Voucher kodi, promo-kod, chegirma kodi, raqamli obuna, kurs, jismoniy mahsulot (yetkazish ma’lumoti alohida so‘raladi va homiyga faqat g‘olib roziligi bilan beriladi).

### 6.2. Birinchi homiy — Sellzen.uz

| Sovrin | Muddat |
| --- | --- |
| Starter | 30 kun |
| Premium | 7 kun |
| VIP | 7 kun |

- Kodlar admin paneldan CSV yoki Excel orqali partiya (batch) sifatida yuklanadi; takroriy kodlar import paytida rad etiladi.
- “Sovg‘ani faollashtirish” tugmasi foydalanuvchini kod avtomatik qo‘yilgan holda `@Sellzenbot` yoki `sellzen.uz` ga olib o‘tadi; kodni ko‘chirish varianti ham qoladi.
- Sellzen uchun adapter (deep-link formati, ishlatilganini qaytarib xabar qiluvchi webhook) ixtiyoriy; voucher tizimi boshqa homiylar kodlari bilan ham xuddi shunday ishlaydi.

### 6.3. Voucher hayot sikli

Holatlar: Available → Reserved → Assigned → Delivered → Redeemed; yon holatlar: Expired, Revoked, Failed. Har bir o‘tish o‘zgarmas `voucher_events` jurnaliga yoziladi (kim, qachon, nima uchun).

- Kod bazada shifrlangan saqlanadi; foydalanuvchiga faqat unga biriktirilganidan keyin ko‘rsatiladi.
- Biriktirish bitta tranzaksiyada `SELECT … FOR UPDATE SKIP LOCKED` bilan qilinadi, shuning uchun bitta kod ikki kishiga tushmaydi.
- Har bir sovrin berish idempotency kaliti bilan himoyalanadi (masalan, `kampaniya + foydalanuvchi + davr`).
- Muddati tugashidan 3 kun oldin eslatma yuboriladi.

### 6.4. Zaxira (inventar)

Har bir sovrin uchun: umumiy zaxira, kampaniyalarga ajratilgan, berilgan, ishlatilgan, qolgan, muddati o‘tgan, bekor qilingan. Zaxira nolga yetganda yangi sovrin berish avtomatik bloklanadi va homiy hamda adminga xabar boradi. Zaxira hech qachon manfiy bo‘lmaydi (bazada CHECK cheklovi).

### 6.5. Taqsimlash usullari

1. Haftalik liga yoki turnir reytingi bo‘yicha (asosiy usul — mahoratga asoslangan).
2. Kunlik chellenj va streak bosqichlari bo‘yicha.
3. Homiy vazifasini bajarganlarga (zaxira tugaguncha, birinchi kelganlarga).
4. Oylik final (liga g‘oliblari o‘rtasida).
5. Tasodifiy tanlov — faqat huquqshunos tasdig‘idan keyin yoqiladi (bo‘lim 10); tanlov urug‘i (seed) oldindan e’lon qilinadi va natija qayta tekshirilishi mumkin.

### 6.6. Dinamik kunlik limit

Har bir sovrin turi uchun alohida hisoblanadi:

```latex
\text{Kunlik limit} = \min(\text{Faol o'yinchilar} \times k,\ \text{Qolgan zaxira} / \text{Qolgan kunlar},\ \text{Kunlik maksimum})
```

- Faol o‘yinchi = oxirgi 24 soatda kamida bitta haqiqiy o‘yinni yakunlagan, Telegram bilan tasdiqlangan, shubhali bo‘lmagan foydalanuvchi (admin ta’rifni o‘zgartira oladi).
- `k` koeffitsiyent, kunlik minimum va maksimum admin paneldan har bir sovrin turi uchun alohida beriladi (masalan, Starter uchun yuqori, VIP uchun past — homiyning tannarxiga qarab).
- Ikki rejim: avtomatik (kun boshida hisoblanadi) va qo‘lda tasdiqlash (admin hisoblangan sonni tasdiqlaydi yoki o‘zgartiradi).

### 6.7. G‘olib jarayoni

1. Tizim g‘olibni aniqlaydi va anti-fraud tekshiruvidan o‘tkazadi.
2. Zaxira tekshiriladi, voucher biriktiriladi.
3. Profilga yoziladi, bot orqali xabar yuboriladi.
4. Foydalanuvchi “Olish” tugmasini bosadi (7 kun ichida; aks holda sovrin zaxiraga qaytadi).
5. Ishlatilganlik kuzatiladi (homiy webhook’i yoki homiy kabinetidagi belgilash orqali).
6. Homiy hisoboti yangilanadi.

## 7. Moderatsiya, xavfsizlik va anti-fraud

Viral ijtimoiy mahsulotda eng katta xavf — anonim haqorat va soxta akkauntlar orqali sovrin yig‘ish. Ikkalasi ham ishga tushirish kunidan avtomatik nazorat qilinadi.

### 7.1. Kontent moderatsiyasi

- Foydalanuvchi yozadigan barcha matn (maktub, o‘z savoli, karta tilagi, ism) yuborilishidan oldin filtrdan o‘tadi: haqoratli so‘zlar lug‘ati (o‘zbek lotin va kirill, rus, ingliz), telefon raqami va havolalar, takroriy spam.
- Shubhali matn uchun AI-klassifikator (haqorat, tahdid, jinsiy kontent, o‘z-o‘ziga zarar) ishlatiladi; yuqori xavfli maktub qabul qiluvchiga yetkazilmaydi va moderator navbatiga tushadi.
- Har bir maktub, test va kartada “Shikoyat” va “Bu odamni bloklash” tugmasi bor. 3 ta shikoyat olgan kontent avtomatik yashiriladi.
- Maktub qutisi egasi anonim maktublarni o‘chirib qo‘yishi yoki faqat Telegram’dagi do‘stlardan qabul qilishi mumkin.
- Moderator navbati: kontent, kim yozgan, shikoyatlar soni, qaror (qoldirish, yashirish, muallifni cheklash, bloklash). Barcha qarorlar audit jurnaliga yoziladi.
- Maqsad: yuqori xavfli shikoyatlar 2 soat ichida ko‘rib chiqiladi.

### 7.2. Voyaga yetmaganlar

- Ro‘yxatda yosh guruhi so‘raladi (13–15, 16–17, 18+); 13 yoshdan kichiklar foydalanmaydi.
- 18 yoshgacha bo‘lganlar uchun: anonim maktub faqat filtrlangan rejimda, reklama segmentlarida yoshga mos bo‘lmagan toifalar o‘chiq, jismoniy sovrin uchun ota-ona roziligi talab qilinishi huquqshunos bilan aniqlanadi.

### 7.3. Autentifikatsiya va API

- Telegram `initData` faqat serverda tekshiriladi; session token (JWT) 1 soat, refresh token 30 kun, qurilmaga bog‘langan.
- Guest token imzolangan, IP va qurilma izi bilan bog‘langan.
- Rate limit: IP, foydalanuvchi va endpoint bo‘yicha (masalan, test yaratish soatiga 10 ta, maktub yozish soatiga 20 ta).
- Bot tokeni, homiy kodlari va kalitlar secret storage’da saqlanadi; admin panel faqat 2FA bilan.

### 7.4. O‘yin va XP xavfsizligi

- Ball va XP faqat serverda hisoblanadi; to‘g‘ri javoblar clientga yuborilmaydi.
- Har bir sessiya va event ID unikal; takroriy yuborish idempotent rad etiladi.
- Inson imkoniyatidan tez natijalar (REAKSIYA < 80 ms, BLITZ da savolga < 300 ms) shubhali deb belgilanadi va reytingdan chiqariladi.

### 7.5. Referral va sovrin anti-fraud

- Referral mukofoti faqat taklif qilingan odam Telegram bilan tasdiqlangan va kamida 2 ta o‘yinni turli kunlarda yakunlaganda beriladi.
- Bir qurilma, IP diapazoni yoki bir xil xatti-harakat namunasidan ko‘p akkaunt ochilsa — “Suspicious” holati, sovrinlar to‘xtatiladi.
- Yangi Telegram akkauntlari (ID diapazoni bo‘yicha taxminiy yoshi past) sovrin uchun qo‘shimcha tekshiruvdan o‘tadi.
- Bir foydalanuvchi bir homiydan bir davrda bitta sovrindan ko‘p ololmaydi (admin sozlaydi).
- G‘oliblar ro‘yxati berilishidan oldin moderator tasdiqlashi mumkin (yuqori qiymatli sovrinlar uchun majburiy).
- Bitta qurilmadan bitta testga ko‘p marta javob berilsa (admin belgilagan chegara, masalan 3 ta), keyingi javoblar uchun Telegram orqali kirish talab qilinadi.

### 7.6. Barqarorlik

Kunlik avtomatik backup (7 kunlik nuqtaga tiklash), Sentry xatolar monitoringi, navbatlarda retry va dead-letter, favqulodda tiklash rejasi (maqsad: 4 soat ichida tiklanish, 15 daqiqadan ko‘p ma’lumot yo‘qotmaslik).

## 8. Admin panel va homiy kabineti

Admin panel platformadagi har bir parametrni kod o‘zgartirmasdan boshqaradi; homiy kabineti esa homiyga o‘z kampaniyasini mustaqil buyurtma qilish va natijani ko‘rish imkonini beradi. Ikkalasi ham ishga tushirishda tayyor.

### 8.1. Rollar

| Rol | Vakolat |
| --- | --- |
| Super Admin | Hamma narsa: global sozlamalar, rollar, moliya, audit |
| Campaign Manager | Homiylar, kampaniyalar, kanal gate, broadcast, kreativ moderatsiyasi, narx jadvali |
| Prize Manager | Sovrinlar, voucher importi, zaxira, g‘oliblarni tasdiqlash |
| Moderator | Kontent shikoyatlari, foydalanuvchini cheklash/bloklash, savollar bazasi |
| Analyst | Analitika va eksport (shaxsiy ma’lumotlarsiz) |
| Homiy foydalanuvchisi (tashqi) | Faqat o‘z kompaniyasi: kampaniyalar, hisobotlar, hujjatlar |

Bir xodim bir nechta rolga ega bo‘lishi mumkin. Ruxsatlar rollar ichida alohida permission sifatida saqlanadi, shuning uchun yangi rol kod yozmasdan yaratiladi.

### 8.2. Admin modullari

1. **Dashboard:** DAU/WAU/MAU, yangi foydalanuvchilar, Telegram va Web ulushi, manba bo‘yicha (Instagram, guruh, referral), K-faktor, halqalar bo‘yicha konversiya, faol kampaniyalar, bugungi daromad, sovrin zaxirasi, ochiq shikoyatlar. Filtrlar: sana, o‘yin, homiy, kampaniya, til, hudud.
2. **Foydalanuvchilar:** qidiruv, profil kartasi, o‘yinlar, referral, XP, sovrinlar, shikoyatlar, holatni o‘zgartirish, ma’lumotni eksport/o‘chirish so‘rovi.
3. **O‘yinlar va kontent:** o‘yin katalogi va sozlamalari (XP, urinish limiti, davomiylik), savollar va lug‘at bazasi (import/eksport), mavsumiy skinlar va kalendar, karta shablonlari, tashqi provayder va litsenziyalar.
4. **Homiylar:** profil, hujjatlar, kabinet foydalanuvchilari, holat, tarix.
5. **Kampaniyalar:** barcha 10 format, tasdiqlash/rad etish, pauza, bekor qilish, limitlar, jonli hisoblagich, hisobot.
6. **Kanal gate:** kanal qo‘shish, bot admin ekanini tekshirish, maqsad limiti, qayta tekshirish natijalari, avtomatik o‘chirish.
7. **Broadcast markazi:** shablon (matn, rasm, tugma), segment, jadval, tezlik rejimi (bepul/pullik), navbat holati, yakuniy hisobot.
8. **Sovrinlar va voucherlar:** sovrin yaratish, CSV/Excel import, zaxira, dinamik limit sozlamalari, g‘oliblar, berish tarixi, bekor qilish va qayta berish.
9. **Moderatsiya:** shikoyatlar navbati, filtr lug‘atlari, avtomatik yashirilgan kontent.
10. **Moliya:** narx jadvali, hisob-fakturalar, to‘lovlar (qo‘lda belgilash), qarzdorlik, kampaniya va homiy bo‘yicha daromad, CSV/Excel eksport.
11. **Bildirishnomalar:** xizmat xabarlari shablonlari, triggerlar, chastota cheklovlari.
12. **Sozlamalar:** platforma nomi va logotipi, tillar va tarjimalar, XP va daraja qoidalari, liga, streak, referral qoidalari, reklama chastotasi, Telegram bot sozlamalari.
13. **Xavfsizlik va audit:** admin login tarixi, audit log (kim, nima, qachon, oldingi va yangi qiymat), shubhali faoliyat, rate limit hodisalari, backup holati.

Muhim amallar (ommaviy broadcast, voucher importi, sovrinni bekor qilish, rol berish) ikkinchi tasdiqlashni talab qiladi.

### 8.3. Homiy kabineti

- Dashboard: faol kampaniyalar, sarflangan budjet, natijalar (ko‘rsatish, bosish, obuna, 7 kunlik saqlanish, vazifa bajarish, voucher berilishi va ishlatilishi).
- Yangi buyurtma: format tanlash, kreativ yuklash, auditoriya, muddat, avtomatik narx hisob-kitobi.
- Sovrinlar: o‘z voucherlarini yuklash (admin tasdig‘i bilan), zaxira holati.
- Hujjatlar: shartnoma, hisob-fakturalar, yakuniy hisobotlar (PDF/Excel).
- Bildirishnomalar: kampaniya tasdiqlandi, limit to‘ldi, zaxira tugayapti.

## 9. Texnik arxitektura

Modular monolith: bitta backend ilovasi, ichida aniq ajratilgan modullar, alohida worker jarayonlari navbatlar uchun. Mikroservislar kerak emas; modul chegaralari keyinchalik ajratishga imkon beradi.

### 9.1. Texnologik stek

| Qism | Texnologiya | Vazifasi |
| --- | --- | --- |
| Frontend (Web + Mini App) | Next.js (React), Telegram Web Apps SDK, i18n | Bitta kod bazasi, guest rejim, SSR preview sahifalar |
| Backend | NestJS (TypeScript) | REST API, WebSocket, biznes mantiq |
| Real-time | Socket.IO + Redis adapter | DAVRA xonalari, jonli leaderboard |
| Navbatlar | BullMQ (Redis) | Broadcast, obuna qayta tekshiruvi, bildirishnomalar, karta generatsiyasi |
| Ma’lumotlar bazasi | PostgreSQL | Asosiy ma’lumotlar, tranzaksion jurnallar |
| Kesh | Redis | `getChatMember` keshi, liderbordlar (sorted set), rate limit |
| Karta generatsiyasi | Satori + resvg (server) | 1080×1920 va 1200×630 PNG, 300 ms ichida |
| Fayllar | S3-mos obyekt saqlash + CDN | Rasmlar, shablonlar, kartalar |
| Analitika | PostHog + ichki dashboardlar | Funnel, retention, K-faktor |
| Monitoring | Sentry, Prometheus/Grafana | Xatolar, kechikish, navbat uzunligi |
| Deploy | Docker, CI/CD, staging + production | Har bir modul testdan keyin chiqadi |

NestJS tanlandi: frontend bilan bitta til (TypeScript), WebSocket va navbatlar uchun tayyor modullar bor. Jamoa Python’da kuchli bo‘lsa, FastAPI ham mos.

### 9.2. Telegram cheklovlari (dizaynga kiritilgan)

| Cheklov | Qiymat | Tizimdagi yechim |
| --- | --- | --- |
| Ommaviy xabar, bepul | \~30 xabar/soniya | Navbat 25 xabar/soniya, `retry_after` hurmati |
| Ommaviy xabar, pullik rejim | 1 000 xabar/soniyagacha, ortig‘i 0,1 Star/xabar | Shoshilinch kampaniyalar uchun yoqiladi, narxga qo‘shiladi |
| Bitta guruhga | 20 xabar/daqiqa | Guruh kartasi 30 soniyada 1 marta tahrirlanadi |
| Bitta chatga | \~1 xabar/soniya | Bildirishnomalar foydalanuvchi bo‘yicha birlashtiriladi |
| Bot bloklangan | 403 javob | Foydalanuvchi “botga yetib bo‘lmaydi”, navbatdan chiqadi |

Manba: [Telegram Bots FAQ](https://core.telegram.org/bots/faq), [grammY — flood limits](https://grammy.dev/advanced/flood).

Xizmat bildirishnomalari va reklama xabarlari bitta umumiy limitdan foydalanadi, shuning uchun navbatda ustuvorlik bor: xavfsizlik > sovrin > xizmat > reklama.

### 9.3. Asosiy jadvallar

| Guruh | Jadvallar |
| --- | --- |
| Foydalanuvchi | users, guest\_identities, telegram\_identities, user\_settings, user\_consents, user\_sessions, user\_devices, user\_status\_history |
| Gamifikatsiya | xp\_transactions, user\_levels, streaks, leagues, league\_members, achievements, user\_achievements |
| O‘yinlar | games, game\_configs, game\_sessions, game\_results, game\_events, question\_bank, word\_bank, daily\_challenges |
| BIZ va maktublar | quizzes, quiz\_questions, quiz\_answers, letter\_boxes, letters, letter\_unlock\_rules |
| Kartalar va skinlar | seasons, skins, card\_templates, template\_unlocks, share\_assets, share\_events |
| Guruh va xonalar | group\_challenges, group\_challenge\_members, rooms, room\_members, room\_events, duels |
| Referral | referrals, referral\_rewards |
| Homiylar | sponsors, sponsor\_users, sponsor\_contracts, sponsor\_assets |
| Kampaniyalar | campaigns, campaign\_placements, campaign\_creatives, channel\_gates, subscription\_checks, sponsor\_tasks, task\_completions, campaign\_events, price\_list |
| Broadcast | broadcasts, broadcast\_segments, broadcast\_deliveries |
| Sovrinlar | prizes, prize\_inventory, prize\_allocations, daily\_prize\_limits, prize\_winners |
| Voucherlar | voucher\_batches, vouchers, voucher\_events |
| Moderatsiya | reports, moderation\_queue, moderation\_actions, word\_filters |
| Moliya | invoices, payments, financial\_transactions |
| Admin | admin\_users, roles, permissions, role\_permissions, audit\_logs, security\_events, system\_settings, translations |

Har bir jadvalda `created_at`, `updated_at`, holat va kerakli indekslar. XP, voucher, sovrin va moliya o‘zgarishlari faqat qo‘shiladigan (append-only) jurnallarda saqlanadi; balanslar shu jurnallardan hisoblanadi. `game_events`, `campaign_events`, `share_events` oylik bo‘laklarga (partition) bo‘linadi.

### 9.4. API guruhlari

REST `/api/v1`, real-time uchun WebSocket. Har bir endpoint uchun OpenAPI sxemasi, ruxsat, validatsiya, xato kodlari va rate limit hujjatlashtiriladi.

- **Auth:** `POST /auth/guest`, `/auth/telegram` (initData), `/auth/telegram-link` (guest→Telegram), `/auth/recover` (tiklash kodi), `/auth/refresh`, `/auth/logout`
- **Profil:** `GET/PATCH /me`, `GET /me/history`, `/me/rewards`, `/me/referrals`, `POST /me/delete-request`
- **BIZ:** `POST /quizzes`, `GET /quizzes/:id`, `POST /quizzes/:id/answers`, `GET /quizzes/:id/leaderboard`
- **Maktublar:** `POST /letter-boxes`, `POST /letter-boxes/:id/letters`, `GET /me/letters`, `POST /letters/:id/report`
- **Kartalar:** `GET /templates`, `POST /templates/:id/unlock`, `POST /share/generate`, `POST /share/events`
- **O‘yinlar:** `GET /games`, `POST /games/:id/sessions`, `POST /sessions/:id/complete`, `GET /games/:id/leaderboard`, `POST /duels`, `POST /duels/:id/accept`, `GET /daily`
- **Guruh va xonalar:** `POST /group-challenges`, `POST /rooms`, `POST /rooms/:id/join|start|leave`, WebSocket `rooms/:id`
- **Homiy vazifalari va gate:** `GET /gates/active`, `POST /gates/:id/check`, `GET /sponsor-tasks`, `POST /sponsor-tasks/:id/complete`
- **Sovrinlar:** `GET /prizes/active`, `GET /me/prizes`, `POST /prizes/:id/claim`, `GET /me/vouchers`
- **Homiy kabineti:** `/sponsor/dashboard`, `/sponsor/campaigns`, `/sponsor/prizes`, `/sponsor/reports`, `/sponsor/invoices`
- **Admin:** `/admin/*` — har bir modul uchun CRUD, `/admin/broadcasts`, `/admin/vouchers/import`, `/admin/moderation`, `/admin/analytics`, `/admin/audit-logs`, `/admin/settings`
- **Webhook:** `POST /webhooks/telegram`, `POST /webhooks/sponsors/:id/redemption` (imzolangan)

### 9.5. Tezlik va yuklama maqsadlari

- API javobi: 95% so‘rov 300 ms ichida (og‘ir analitika alohida replika bazada).
- Birinchi ekran: 3G ulanishda 2 soniya, JS hajmi boshlang‘ich sahifa uchun 200 KB dan kam.
- Yuklama testi ishga tushirishdan oldin: 10 000 bir vaqtdagi foydalanuvchi, 1 000 DAVRA xonasi, soatiga 500 000 o‘yin yakuni, 2 mln qatorli broadcast navbati.

### 9.6. Lokalizatsiya

Barcha matnlar tarjima jadvalida (o‘zbek lotin, rus, ingliz); kodga qattiq yozilmaydi. Yangi til admin paneldan qo‘shiladi. Savollar bazasi ham til bo‘yicha belgilanadi.

## 10. Huquqiy talablar

Huquqiy tekshiruv ishlab chiqish bilan parallel boshlanadi va ishga tushirishni kechiktirmasligi uchun 6-haftagacha yakunlanadi. Quyidagi bandlar huquqshunos tomonidan tasdiqlanishi shart (bu TZ huquqiy maslahat emas).

### 10.1. Shaxsiy ma’lumotlar va server joylashuvi

- Asosiy akt — “Shaxsiy ma’lumotlar to‘g‘risida”i ZRU-547 qonun (2019). 2026-yil 26-martda qabul qilingan ZRU-1125 o‘zgartishlari bilan majburiy lokalizatsiya qisqargan: endi asosan biometrik va genetik ma’lumotlar hamda telekom operatorlarining abonent ma’lumotlari O‘zbekistondagi serverda saqlanishi shart. 2026-yil 29-iyuldagi qaror bilan 49 ta “yetarli himoya” mamlakatiga soddalashtirilgan uzatish ruxsat etilgan.
- Platforma biometrik ma’lumot yig‘maydi. Shunga qaramay, tavsiya: asosiy bazani O‘zbekistondagi data-markazda (yoki tasdiqlangan ro‘yxatdagi mamlakatda) joylashtirish va bu tanlovni huquqshunos bilan yozma tasdiqlash.
- Ro‘yxatda aniq rozilik: shartlar va maxfiylik siyosati (majburiy), reklama xabarlari (alohida, ixtiyoriy belgi).
- Foydalanuvchi o‘z ma’lumotini ko‘rish, eksport qilish va o‘chirish huquqiga ega.

Manbalar: [DLA Piper — Data Protection in Uzbekistan](https://www.dlapiperdataprotection.com/?c=UZ&t=law), [Legal500 — ZRU-1125 o‘zgartishlari](https://www.legal500.com/developments/thought-leadership/legislative-updates-in-the-field-of-artificial-intelligence-and-personal-data-regulation-uzbekistan/), [Kun.uz — 49 mamlakat ro‘yxati](https://kun.uz/en/news/2026/08/04/uzbekistan-approves-49-countries-for-simplified-personal-data-transfers).

### 10.2. Ishga tushirishgacha tayyorlanadigan hujjatlar

- [ ] Foydalanish shartlari (o‘zbek, rus)
- [ ] Maxfiylik siyosati
- [ ] Jamoa qoidalari (maktub va kontent uchun taqiqlar)
- [ ] Sovrinli kampaniyalar umumiy qoidalari + har bir kampaniya uchun alohida qoidalar sahifasi
- [ ] Homiylik va reklama shartnomasi shabloni
- [ ] Voucher foydalanish shartlari
- [ ] Reklama xabarlaridan voz kechish tartibi

### 10.3. Tekshirilishi shart bo‘lgan savollar

- Tasodifiy sovrin tanlovi “rag‘batlantiruvchi lotereya” sifatida litsenziya yoki ro‘yxatdan o‘tishni talab qiladimi; mahoratga asoslangan (reyting) sovrinlar uchun qanday talablar bor.
- Reklama to‘g‘risidagi qonun: reklama yorlig‘i, til talablari, voyaga yetmaganlarga reklama cheklovlari.
- 18 yoshgacha foydalanuvchilar uchun rozilik va jismoniy sovrin berish tartibi.
- Anonim maktublar uchun platforma javobgarligi va huquqni muhofaza qilish organlari so‘rovlariga javob tartibi.
- Sovrinlar bo‘yicha soliq majburiyatlari (homiy yoki platforma tomonida).

### 10.4. Telegram qoidalari

Bot va Mini App Telegram’ning bot va Mini App shartlariga mos bo‘ladi: spam yo‘q, foydalanuvchi bot bilan muloqot boshlamaguncha unga xabar yuborilmaydi, reklama xabarlarida voz kechish imkoni bor. Platforma foydalanuvchidan to‘lov olmagani uchun raqamli tovarlarni Telegram Stars orqali sotish talabi qo‘llanilmaydi.

## 11. Analitika va KPI

Asosiy ko‘rsatkich (North Star) — haftalik “faol yaratuvchilar”: o‘tgan 7 kunda o‘z testi, maktub qutisi, kartasi yoki dueli kamida 3 ta do‘stdan javob olgan foydalanuvchilar soni. Bu raqam bir vaqtda o‘sish, qaytish va homiy uchun auditoriyani ko‘rsatadi.

### 11.1. Maqsadli ko‘rsatkichlar (ishga tushirishdan keyingi 8 hafta)

| Ko‘rsatkich | Maqsad | Nima uchun muhim |
| --- | --- | --- |
| Umumiy K-faktor | ≥ 0,8 | O‘sish reklamasiz davom etadi |
| BIZ: javob beruvchidan yaratuvchiga | ≥ 25% | Asosiy halqa ishlayapti |
| Instagram’dan kelib, 30 soniyada o‘ynash | ≥ 70% | Guest-first to‘siq yo‘qligi |
| D1 / D7 / D30 retention | 35% / 18% / 8% | Mahsulot doimiyligi |
| Telegram ulash (guest→Telegram) | ≥ 30% | Homiy uchun auditoriya |
| Gate’dan keyin ilovada qolish | ≥ 80% | Monetizatsiya o‘sishni o‘ldirmayapti |
| 7 kundan keyin obunada qolgan | ≥ 60% | Homiy uchun sifatli natija |
| Reklama xabarini o‘chirganlar | ≤ 3% har broadcastda | Bazani saqlash |

Maqsadlar dastlabki taxmin; birinchi 4 hafta ma’lumotidan keyin qayta belgilanadi.

### 11.2. Hisobotlar

- **Auditoriya:** DAU, WAU, MAU, yangi, qaytgan, faolsiz, manba (Instagram, Telegram guruh, shaxsiy chat, referral, organik), platforma (Web/Mini App).
- **Viral:** har bir halqa uchun: ulashish → ochish → o‘ynash → yaratish funneli; K-faktor kunlik va haftalik.
- **O‘yinlar:** boshlash, yakunlash, o‘rtacha vaqt, xonadagi o‘rtacha ishtirokchi, duel qabul qilish.
- **Retention:** kohortlar, streak taqsimoti, liga faolligi, mavsum effekti.
- **Reklama:** ko‘rsatish, bosish, CTR, gate konversiyasi, 24 soat va 7 kunlik obuna saqlanishi, broadcast yetkazish va o‘chirish, vazifa bajarish, natija uchun narx.
- **Sovrinlar:** zaxira, berilgan, olingan, ishlatilgan, muddati o‘tgan, faol foydalanuvchiga sovrin qiymati.
- **Moliya:** homiy va kampaniya bo‘yicha daromad, to‘lanmagan summalar, pullik broadcast xarajati, kampaniya bo‘yicha sof hissa.
- **Moderatsiya:** shikoyatlar soni, ko‘rib chiqish vaqti, avtomatik yashirilgan kontent ulushi.
- **Savol sifati:** har bir savol uchun to‘g‘ri topish ulushi, bazaviy ko‘rsatkich (eng ko‘p tanlangan variant ulushi), variantlar taqsimoti; 33–60% oralig‘idan chiqqan savollar ro‘yxati.
- **Reklamaning o‘sishga ta’siri:** Web tashrif buyuruvchilarining bir qismi (masalan, 10%) doimiy reklamasiz nazorat guruhida qoladi; ikki guruhda yaratish, ulashish va K-faktor solishtiriladi. Reklama o‘sishni sezilarli pasaytirsa, admin joylashuvlarni qisqartiradi.
- **Daraja va viloyatlar:** Kumush/Oltin/Olmos darajaga chiqqan testlar ulushi, viloyat tanlaganlar ulushi, viloyatlar bo‘yicha faollik.

Barcha hisobotlar CSV va Excel’ga eksport qilinadi; homiy faqat o‘z kampaniyasi bo‘yicha agregat ma’lumotni ko‘radi.

### 11.3. Event lug‘ati

Event nomi `obyekt_harakat` formatida (`quiz_created`, `quiz_answered`, `letter_sent`, `letter_unlocked`, `share_clicked`, `share_opened`, `gate_shown`, `gate_passed`, `gate_abandoned`, `broadcast_delivered`, `prize_claimed` va hokazo). Har bir eventda: foydalanuvchi ID (yoki guest ID), sessiya, platforma, manba, `ref`, til, vaqt. To‘liq lug‘at 0-haftada alohida hujjat sifatida tasdiqlanadi.

## 12. Yagona ishga tushirish rejasi

Hech bir modul keyinga qoldirilmaydi: barcha ish oqimlari parallel boradi va bitta ommaviy relizda chiqadi. 14-dekabrda boshlansa, ommaviy ishga tushirish 2027-yil 8-mart atrofida bo‘ladi — Navro‘z mavsumidan ikki hafta oldin, birinchi katta viral to‘lqinni ushlash uchun.

**Ishga tushirish rejasi (14-dekabrdan boshlanganda):**

| Ish oqimi | Boshlanish | Tugash |
| --- | --- | --- |
| Dizayn va hujjatlar | 2026-12-14 | 2026-12-27 |
| Huquqiy tekshiruv | 2026-12-14 | 2027-01-24 |
| Savollar, lug‘at, skinlar | 2026-12-14 | 2027-02-14 |
| Core: auth, profil, bot | 2026-12-21 | 2027-01-24 |
| Viral o‘yinlar | 2026-12-28 | 2027-02-14 |
| Admin, moderatsiya | 2026-12-28 | 2027-02-21 |
| Homiylar va sovrinlar | 2027-01-04 | 2027-02-21 |
| Jonli xona va mini-o‘yinlar | 2027-01-11 | 2027-02-21 |
| Yuklama testi | 2027-02-15 | 2027-02-21 |
| Yopiq beta, 500 kishi | 2027-02-22 | 2027-03-07 |
| Ommaviy ishga tushirish | 2027-03-08 | — |

Ish oqimlari bir-birini kutmaydi: core platforma 6-haftada tayyor bo‘ladi va o‘yinlar unga ulanib boradi; yuklama testi va yopiq beta oxirgi uch haftani egallaydi.

### 12.1. Kerakli jamoa

To‘liq hajmni 12 haftada chiqarish uchun taxminan 14 kishilik jamoa kerak. Jamoa kichikroq bo‘lsa, hajm o‘zgarmaydi, lekin sana mutanosib suriladi.

| Rol | Soni | Asosiy vazifa |
| --- | --- | --- |
| Product owner / PM | 1 | Ustuvorlik, qabul, analitika |
| UX/UI dizayner | 1 | Barcha ekranlar, kartalar, skinlar |
| Illyustrator / motion | 1 | Mavsumiy skinlar, shablonlar, animatsiyalar |
| Frontend (Next.js, Mini App) | 3 | Web, Mini App, admin panel, homiy kabineti |
| Backend (NestJS) | 3 | API, Game Engine, navbatlar, real-time, voucherlar |
| QA | 1 | Avtomatik va qo‘lda testlar, yuklama testi |
| DevOps (yarim stavka) | 1 | Infratuzilma, CI/CD, monitoring, backup |
| Kontent muharriri (uz/ru/en) | 2 | 3 000 savol, 20 000 so‘z, BIZ to‘plamlari |
| Homiy sotuvi menejeri | 1 | Ishga tushirishgacha 5 ta homiy bilan shartnoma |
| Huquqshunos (tashqi) | — | Bo‘lim 10 dagi hujjatlar va savollar |

Moderator ishga tushirish kunidan ishlaydi (boshida 1 kishi, kunlik shikoyatlar soniga qarab ko‘paytiriladi).

### 12.2. Ishga tushirish oldidan tayyor bo‘lishi kerak

- Sellzen.uz va kamida 4 ta boshqa homiy bilan imzolangan shartnoma, birinchi kampaniyalar kreativi tasdiqlangan.
- Navro‘z skinlari, BIZ savol to‘plami va karta shablonlari tayyor.
- 50–100 ta faol Telegram guruhi (maktab, universitet, kurs, shahar guruhlari) adminlari bilan guruh chellenjini o‘tkazish kelishilgan.
- 20–30 ta mikro-bloger bilan “menga maktub yoz” va BIZ testi Story kampaniyasi rejalashtirilgan.
- Yopiq beta natijalari bo‘yicha K-faktor va 30 soniyalik kirish mezoni tekshirilgan.

### 12.3. Ishga tushirishdan keyingi doimiy ish

Bu “keyingi bosqich” emas, balki mahsulotning doimiy ritmi. Ishga tushirishdan keyingi birinchi 4 hafta har kuni ko‘rsatkichlar ko‘rib chiqiladi va kichik tuzatishlar har kuni chiqariladi (Archa.site shu tarzda ishlaydi). Keyin: har hafta yangi kunlik chellenjlar va savollar, har oy yangi mavsumiy skin yoki shablon, har chorakda bitta yangi o‘yin (admin paneldan, kod o‘zgarishisiz yoki SDK orqali), Qozog‘iston va Qirg‘iziston tillarini tarjima jadvaliga qo‘shish.

## 13. Qabul mezonlari va ochiq qarorlar

Platforma quyidagi har bir mezon staging va production’da sinovdan o‘tgandan keyin qabul qilinadi.

### 13.1. O‘sish va platforma

- [ ] Instagram ichki brauzeridan kirgan foydalanuvchi ro‘yxatdan o‘tmasdan 30 soniya ichida do‘stining testiga javob beradi va o‘z testini yaratadi.
- [ ] Do‘st havolasi bilan kelgan odam birinchi o‘yinigacha hech qanday gate yoki login ko‘rmaydi.
- [ ] Guest profil Telegram’ga ulanganda barcha ma’lumot yo‘qolmasdan ko‘chadi; tiklash kodi ishlaydi.
- [ ] Telegram’da va Web’da bitta foydalanuvchi bitta profilga ega; `initData` serverda tekshiriladi.
- [ ] Har bir ulashiladigan obyekt Story va havola uchun PNG kartani 300 ms ichida yaratadi.
- [ ] Barcha `ref` va `src` parametrlari analitikada ko‘rinadi; K-faktor dashboardda hisoblanadi.

### 13.2. O‘yinlar

- [ ] 11 ta o‘yin/mexanikaning har biri ishlaydi, admin paneldan yoqiladi/o‘chiriladi.
- [ ] Sirli maktublar tanlangan shart bo‘yicha (3 do‘st, yakshanba 21:00, sana) to‘g‘ri ochiladi.
- [ ] Guruh chellenji reytingi Telegram limitiga tushmasdan yangilanadi.
- [ ] DAVRA xonasi 50 ishtirokchi bilan yuklama testidan o‘tadi.
- [ ] Ball va XP faqat serverda hisoblanadi; client so‘rovini o‘zgartirib XP qo‘shib bo‘lmaydi.

### 13.3. Monetizatsiya va sovrinlar

- [ ] Homiy kabinetdan buyurtma beradi, admin tasdiqlaydi yoki rad etadi, kampaniya avtomatik boshlanadi va tugaydi.
- [ ] Kanal gate obunani tekshiradi, limit to‘lganda kanalni o‘chiradi, 24 soat va 7 kunlik qayta tekshiruv hisobotda ko‘rinadi.
- [ ] Broadcast 2 mln qatorli navbatni 429 xatosiz yuboradi va yakuniy hisobot beradi; haftalik chastota cheklovi buzilmaydi.
- [ ] Voucherlar CSV/Excel’dan import qilinadi; parallel 1 000 so‘rovda ham bitta kod ikki kishiga berilmaydi.
- [ ] Zaxira manfiyga tushmaydi; dinamik kunlik limit har bir sovrin turi uchun alohida ishlaydi.
- [ ] Starter 30 kun, Premium 7 kun, VIP 7 kun muddatlari to‘g‘ri hisoblanadi; Sellzen deep-link kodni avtomatik qo‘yadi.
- [ ] Guest foydalanuvchi sovrin ololmaydi.

### 13.4. Admin, xavfsizlik va moderatsiya

- [ ] 6 ta rolning ruxsatlari to‘g‘ri ishlaydi; homiy boshqa homiy ma’lumotini ko‘ra olmaydi.
- [ ] Barcha muhim amallar audit jurnaliga oldingi va yangi qiymat bilan yoziladi.
- [ ] So‘z filtri o‘zbek (lotin va kirill) va rus tilidagi test ro‘yxatini ushlaydi; shikoyat oqimi ishlaydi.
- [ ] Backup tiklash sinovdan o‘tgan; monitoring va ogohlantirishlar sozlangan.
- [ ] Huquqiy hujjatlar e’lon qilingan va rozilik oqimi ishlaydi.

### 13.5. Ochiq qarorlar (ishga tushirishdan oldin)

| Savol | Kim hal qiladi | Muddat |
| --- | --- | --- |
| Platforma nomi va brendi | Asoschi | 0-hafta |
| Server joylashuvi (O‘zbekiston yoki ruxsat etilgan mamlakat) | Asoschi + huquqshunos | 1-hafta |
| Tasodifiy tanlov yoqiladimi | Huquqshunos | 6-hafta |
| Homiy formatlari uchun boshlang‘ich narxlar | Asoschi + sotuv | 8-hafta |
| Pullik broadcast rejimidan foydalanish chegarasi | Asoschi | 8-hafta |
| GAMEE va boshqa provayderlar bilan muzokara | Asoschi | Parallel, ishga tushirishga bog‘liq emas |
