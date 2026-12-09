# O‘sish, yuqumlilik va xarajat tahlili — 2026-12-09

Manba: `docs/tz.md` (2-bo‘lim), `docs/status-audit.md`, `docs/ops.md`, `docs/audit-admin-sellzen.md` va bugungi IQ/duel ishi.
**Belgilash:** [FAKT] repoda tekshirilgan · [TAXMIN] mening hisobim, haqiqiy raqam emas · [TEKSHIRILMAGAN] telefonda/real ma'lumotda ko‘rilmagan.
archa.site sandbox'dan ochilmadi, uning raqamlari (4,44 mln, kuniga ~1 mln) [TEKSHIRILMAGAN]; tz.md dagi 7-dekabr ko‘rsatkichi (3,28 mln) eskirgan.

## 1. Nima uchun odamlar ulashadi (maqtanish hissi)

Odam ulashadi, agar xabar uni **yaxshi ko‘rsatsa** yoki **do‘stini o‘yinga tortsa**. Archa o‘sishining sababi: natija ijtimoiy kapital ("meni shuncha do‘stim taniydi"), ulashish esa o‘yinning bir qismi.

| Tuyg‘u                                                | Davra'da hozir                  | Bo‘shliq                                                                                                                |
| ----------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Maqtanish ("men shuncha oldim")                       | IQ natijasi, BLITZ ball, daraja | IQ uchun faqat eski oddiy karta; yangi sertifikat rasm sifatida ulashilmaydi [FAKT]                                     |
| Solishtirish ("sen mendan o‘tolmaysan")               | Asinxron duel, revansh          | Natija ekranida duel va ulashish 2 ta alohida qadam; birinchi urinishda chaqiruv matni buzuq edi (bugun tuzatildi, #25) |
| Maqom ("men top 5%")                                  | Foiz (percentile), IQ reyting   | Foiz sertifikatda mayda; "Toshkentda 3-o‘rin" kabi hududiy maqtanish yo‘q                                               |
| O‘zaro qarz ("u meni chaqirdi, javob berishim kerak") | Duel, BIZ javobi                | Chaqiruvga javob bergach avtomatik "revansh/yangisini yarat" taklifi kuchsiz                                            |
| Qiziqish ("do‘stlarim meni qanday biladi")            | BIZ, sirli maktublar            | Ikkalasi yaxshi, lekin bosh sahifada birinchi bo‘lib turmaydi                                                           |
| Jamoaviy g‘urur                                       | Viloyat reytingi (TZ)           | IQ/BLITZ natijalari viloyat reytingiga ulanmagan [TEKSHIRILMAGAN]                                                       |

## 2. Eng kuchli o‘sish pog‘onalari (tartib bilan)

1. **Sertifikat — rasm sifatida.** IQ natijasi eng kuchli "maqtanish" ob'ekti. 1080x1920 Story rasmi: ism, katta IQ, unvon, shkala, "Meni yeng" QR/havola. Hozir karta route'i faqat matnli eski ko‘rinishda. Eng katta qadam.
2. **Natija ekranida bitta asosiy tugma.** "Do‘stimni yengib ko‘r" bosilsa darhol Telegram ulashish oynasi ochilsin (bugun IQ'da chaqiruv ikki qadam). Chaqiruv matni oldindan yozilgan: "{ism} IQ testda 118 oldi. Sen mendan o‘tolasanmi? 👇".
3. **Qarshi tomonga "yengish" nishoni.** Chaqirilgan odam ekranida chaqiruvchining natijasi ko‘rinsin ("U 118 oldi, sen?"). Maqsad aniq bo‘lsa, odam o‘ynaydi. Ball yashirilsa ham qiziqish qoladi, lekin aniq raqam ko‘proq bosadi [TAXMIN].
4. **Revansh va "uchinchi kishini chaqir" zanjiri.** Duel tugagach: yutgan odamga "yutding, yana kimni yengasan?", yutqazganga "revansh". Har duel keyingi duelni tug‘dirsin.
5. **Do‘stlar reytingi (shaxsiy).** Global reytingdan ko‘ra "do‘stlarim ichida men nechanchi" kuchliroq: 3-4 do‘st bo‘lsa ham o‘rin ko‘rinadi. Hozir faqat global top-10 [FAKT].
6. **Hududiy maqtanish.** "Toshkent IQ reytingida 2-o‘rinda; yordam ber". Viloyat tanlash TZ'da bor, IQ/BLITZ ga ulash kerak.
7. **Guruh formati.** Bot guruhda "bu guruhning eng aqllisi kim?" IQ/BLITZ chellenji; guruh reytingi har kuni yangilanadi (TZ 2.1, tayyor mexanika, IQ'ga ulanmagan).
8. **Navro‘z to‘lqini (21-mart).** Mavsumiy skin va maxsus karta; 8 mart atrofida ishga tushirish rejasi TZ'da.

## 3. Viral hisob (qanday o‘lchaymiz)

K = (bir foydalanuvchi yuboradigan chaqiruvlar) x (ochish ulushi) x (o‘ynab yakunlash ulushi) x (yaratuvchiga aylanish ulushi).
Misol, [TAXMIN, faqat tartib uchun]: 40% ulashadi x 3 odamga x 50% ochadi x 60% yakunlaydi = K ~ 0,36 bir bosqichda. K>=1 uchun ulashish ulushi yoki har ulashishdagi odam soni 2-3 baravar oshishi kerak: shuning uchun **ulashish bitta bosish** (2-band) va **chaqiruvga javob bergach yana chaqirish** (4-band) kerak.
Hozir `share_events` va `analytics_events` jadvallari bor; admin hisobotlarda halqa funneli (ulashish, ochish, o‘ynash, yaratish) mavjud [FAKT]. Birinchi kunlar ma'lumoti kelgach, ulashish ulushi va ochish ulushini haqiqiy raqamda yozamiz.

## 4. Xarajat: loyiha pul sarflaydimi?

**Ha, bepul bo‘lgani bilan infratuzilma xarajat bor.** Narxlar Railway/boshqa xizmatlarning joriy tarifiga bog‘liq, men tekshirmadim: pastdagilar tartib uchun [TAXMIN].

| Modda                                      | Hozir                       | O‘sganda                                                                                          | Izoh                                                             |
| ------------------------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Railway: web, api, worker, Postgres, Redis | kichik, oyiga o‘nlab dollar | 30 000 onlayn: 10-20 api + 4-8 web replika, Postgres 8 vCPU/8 GB (docs/ops.md) → yuzlab dollar/oy | Eng katta doimiy modda; trafik ko‘paygani sari chiziqli o‘sadi   |
| Rasm/karta yaratish (Satori+resvg)         | CPU                         | Har ulashilgan karta CPU sarflaydi                                                                | Keshlash va CDN kerak; kuchli viral = ko‘p karta                 |
| Telegram bildirishnomalar                  | bepul (25/s)                | Pullik broadcast faqat shoshilinch kampaniyada, narxi homiyga qo‘shiladi (TZ 5.2)                 | Odatda foydalanuvchi uchun xarajat yo‘q                          |
| Sentry, PostHog                            | bepul tarif                 | Hajm oshsa pullik                                                                                 | Faqat 5xx yuboriladi, hajm kichik                                |
| Sellzen ovoz daqiqasi                      | Davra sovrini orqali        | ~ $0,058/daq har bepul foydalanuvchiga (audit-admin-sellzen.md)                                   | Sellzen tomonida kunlik limit (`DAVRA_DAILY_CODE_CAP`) shu uchun |
| Sovrinlar                                  | 0                           | 0                                                                                                 | Homiy o‘z mahsulotida beradi, platforma pul to‘lamaydi (TZ 1)    |
| Yuridik, domen, BotFather                  | bir martalik                | —                                                                                                 | Egasi hal qiladi                                                 |

**Bepul berish nimani yo‘qotadi?** Foydalanuvchidan pul olinmaydi (qat'iy qoida). Yo‘qotish xavfi: (a) infratuzilma o‘sishi daromaddan oldin kelishi; (b) bepul Sellzen kodlari xarajat tug‘dirishi. Himoya: (1) daromad homiylar va reklamadan kelishi (TZ 5, 10 format), foydalanuvchi to‘lamaydi; (2) Sellzen kod limiti; (3) Railway'da byudjet ogohlantirishi; (4) trafik oshganda replika bosqichma-bosqich.
**Daromad tomoni hozir:** reklama tarmog‘i ulanmagan (`adnet.slot_url` egasi ulaydi), homiy kampaniyalari kamida bitta real homiy kerak [FAKT: status-audit]. Ya'ni **hozir daromad nolga yaqin, xarajat bor**. O‘sish tez bo‘lsa, birinchi homiy va reklama ulanmasa, oylik xarajat daromaddan oshadi.

## 5. Tavsiya etilgan navbat (qisqa)

1. Chaqiruv ulashish: IQ natijasidan to‘g‘ridan-to‘g‘ri ulashish oynasi + chaqiruvchining balli (kichik ish).
2. Sertifikatni rasm (Story) sifatida (o‘rta ish, eng katta ta'sir).
3. Do‘stlar reytingi + duel/revansh zanjiri.
4. IQ/BLITZ ni viloyat va guruh reytingiga ulash.
5. Egaga: birinchi homiy yoki reklama tarmog‘ini ulash, Railway byudjet ogohlantirishi, GitHub billing.
