# Admin panel auditi va Sellzen integratsiya rejasi — 2026-12-08

Manba: `docs/tz.md` (6.2, 8, 11), `plan.md`, `status-audit.md`, `open-questions.md`, Davra kodi (`apps/api/src/modules/{admin,prizes,finance,analytics,sponsors}`, `apps/web/src/components/admin`, `messages/uz.json`) va **Sellzen.ai** kodi (`server/promo.ts`, `passes.ts`, `acquisition.ts`, `botFlow.ts`, `docs/PASSES.md`).
Tekshirilmagan: ilova brauzerda ishga tushirilmadi, Railway holati ko‘rilmadi, Sellzen narx rejalari (`PLAN_IDS`) va `src/lib/discount.ts` to‘liq o‘qilmadi. Quyidagilar — kod va hujjat o‘qishdan olingan xulosa.

---

## 1. Umumiy holat (qisqa)

- Backend asosi kuchli: voucher hayot sikli, `SKIP LOCKED`, append-only jurnallar, HMAC webhook, 2FA, audit.
- Admin **ko‘rinishi** esa hozircha "dasturchi uchun": atamalar texnik, hisobotlar kam, boshqaruv tugmalarining bir qismi yo‘q.
- Sellzen bilan integratsiya hozir **faqat bir yo‘nalishli**: admin Sellzen kodlarini qo‘lda CSV bilan yuklaydi. Sellzen tomonida Davra uchun hech narsa yo‘q — shuning uchun "kodni Sellzen beradi va Sellzen tan oladi" talabi hozir bajarilmaydi.

## 2. Sellzen integratsiyasi

### 2.1. Hozir nima bor

| Davra tomoni                                                                                                                        | Sellzen tomoni                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prize (Starter/Premium/VIP), CSV import, `deepLinkTemplate`, `POST /webhooks/prizes/:id/redeemed` (HMAC-SHA256 kod), `redeemByCode` | `promo_codes` jadvali: `days`, `voice_min`, `max_uses`, `expires_at`, `percent`; foydalanuvchi **Tariflar** sahifasida kiritadi (`POST /api/promo/redeem`); kodni faqat admin sessiyasi bilan yaratish mumkin |
| Kod bazada shifrlangan, faqat g‘olibga ochiladi                                                                                     | Kod 4–20 ta lotin harf/raqam, **bosh harfga o‘tkaziladi, probel va "-" olib tashlanadi**                                                                                                                      |
| Webhook qabul qiladi                                                                                                                | **Webhook yuborish yo‘q**, mashina-mashina (API kalit) kirish yo‘q                                                                                                                                            |
| —                                                                                                                                   | Manba kuzatuvi bor: `/start src-<manba>-<kampaniya>` va `utm_source` → `acquisition` jadvali (Davra uchun tayyor!)                                                                                            |

### 2.2. Uzilishlar (bo‘shliqlar)

1. **Kodni kim yaratadi?** Hozir admin ikki joyda qo‘lda ishlaydi (Sellzen admin → CSV → Davra admin). Xato va kechikish xavfi katta.
2. **Tarif mos kelmaydi.** Sellzen promo kodi faqat "N kun bepul General English (+ovoz daqiqasi)" yoki "% chegirma" beradi. Davra esa Starter 30 kun / Premium 7 / VIP 7 sotadi. Tariflar xaritasi (Davra sovrin → Sellzen reja/kun/ovoz) belgilanmagan.
3. **Kod normallashtirish xavfi.** Sellzen kodni UPPERCASE qilib saqlaydi; Davra `codeHash`i kodni qanday normallashtirishini tekshirish kerak, aks holda webhook "VOUCHER_NOT_FOUND" qaytaradi (kod `ab-12` va `AB12` farqli hisoblanadi). Ikki tomonda **bitta** normalizatsiya qoidasi bo‘lsin.
4. **Qaytib xabar yo‘q.** Sellzen ishlatilgan kodni Davra'ga yubormaydi → Davra'da voucher "Redeemed" bo‘lmaydi, hisobotlar noto‘g‘ri.
5. **Muddat ma’nosi ikki xil.** Davra `validityDays` = voucher berilgandan keyingi amal muddati; Sellzen `days` = faollashtirgach beriladigan foyda muddati, `expires_at` = kodni kiritish muddati. Aniq belgilanmagan.
6. **Homiyga natija ko‘rinmaydi:** Davra'dan kelgan nechta yangi Sellzen foydalanuvchisi bo‘ldi, nechtasi pullik tarifga o‘tdi — TZ 8.3 talab qiladi, ma’lumot yo‘q.
7. **Deep-link xavfi.** Sellzen ilovasi noma’lum hash manzilni bosh sahifaga yo‘naltiradi (o‘zining `PARTNERS_OPEN_ACCESS.md` da yozilgan xato). `?promo=KOD` ni qabul qilib, kirmagan mehmonni kirishga olib borib, kirgach kodni avtomatik qo‘yadigan oqim hali yo‘q.
8. **Xarajat nazorati:** Sellzen'da ovoz daqiqasi pul turadi (≈ $0,058/daq). Davra'dan oqib keladigan bepul foydalanuvchilar uchun Sellzen tomonida kunlik/umumiy limit kerak.

### 2.3. Tavsiya etilgan arxitektura (TZ 6.2 "adapter" — ixtiyoriy deydi, lekin siz talab qilyapsiz, shuning uchun yoqiladi)

Prinsip: Davra o‘zgarmasdir — **sponsor-agnostik** qoladi (CLAUDE.md: "faqat Sellzen uchun modul yo‘q"). Sellzen adapteri — umumiy "sponsor connector" interfeysi + bitta konfiguratsiya.

**Tanlangan model: partiyalab olish (batch pull) + avto-to‘ldirish.**
Just-in-time (har g‘olibga alohida so‘rov) emas: u voucher zaxirasi/`SKIP LOCKED`/zaxira tugashi qoidalarini (TZ 6.3–6.4) chetlab o‘tadi va Sellzen o‘chiq bo‘lsa g‘olib kutib qoladi.

Oqim:

1. **Sellzen**: `POST /api/partner/davra/codes` (yangi, **API kalit** bilan, idempotent `batchId`): `{prize: "starter", count: 500, batchId}` → Sellzen o‘zi `promo_codes` ga `source='davra'`, `plan/days/voiceMin`, `max_uses=1`, `expires_at` bilan yozadi va kodlar ro‘yxatini qaytaradi.
2. **Davra**: Prize'ga "Sellzen'dan to‘ldirish" tugmasi + zaxira `< chegara` bo‘lsa avtomatik so‘rov (worker, BullMQ). Kodlar mavjud `VoucherBatch` importi orqali kiradi (dublikat rad etiladi, 2FA/audit saqlanadi).
3. **G‘olib** kodni ochadi → "Sovg‘ani faollashtirish" → `https://sellzen.uz/#/tariflar?promo={code}&src=davra` (yoki `@Sellzenbot?start=promo_{code}`; `src-davra-starter` Sellzen'ning mavjud `acquisition` mexanizmiga tushadi).
4. **Sellzen** kodni tan oladi (`redeemCode`), foydalanuvchiga foyda beradi va **imzolangan webhook** yuboradi: `POST davra/api/v1/webhooks/prizes/:prizeId/redeemed`, `X-Davra-Signature`, qayta urinish (eksponensial) — Davra allaqachon idempotent (`redeem`).
5. **Kengaytirilgan webhook hodisalari** (shaxsiy ma’lumotsiz): `redeemed`, `new_user: true|false`, `converted_to_paid` (agregat uchun). Davra bularni sovrin hisobotiga va homiy kabinetiga ulaydi.
6. **Kunlik solishtirish (reconcile)**: Davra ↔ Sellzen holatlari (berilgan/ishlatilgan/muddati o‘tgan) farqi — admin "Sellzen sinxronligi" kartasida; farq bo‘lsa audit ogohlantirishi.

Sellzen tomonida qilinadigan ishlar (alohida repo, **Sofsavdo/Sellzen.ai**): `promo_codes` ga `source`, `plan`, `batch_id`; partner API kalit (hash saqlanadi) va `X-Partner-Signature`; chiquvchi webhook + retry jadvali; `?promo=` deep-link oqimi + e2e test; Davra manbasi uchun kunlik limit va ovoz daqiqasi qopqog‘i; kodni normallashtirish bo‘yicha bitta qoida.

Davra tomonida: `SponsorConnector` interfeysi (`issueBatch`, `verifyWebhook`, `deepLink`) → `sellzen` implementatsiyasi; `Prize.connector` + `connectorConfig` maydoni (migratsiya); worker `replenish` navbati; `voucher.redeemed` hodisasiga `new_user`/`converted` metama’lumot; kontrakt-testlar (ikki tomon, `TEST` prefiksli sandbox kodlar).

### 2.4. Integratsiya bosqichlari

| #   | Ish                                                                          | Kimda             | Natija                                   |
| --- | ---------------------------------------------------------------------------- | ----------------- | ---------------------------------------- |
| S0  | Qarorlar: tarif xaritasi, muddat ma’nosi, kod normalizatsiyasi, kunlik limit | Egasi + ikki repo | 1 sahifalik shartnoma                    |
| S1  | Sellzen: partner API + `source/plan` + deep-link `?promo=` + webhook         | Sellzen.ai        | Staging'da kod yaratiladi va tan olinadi |
| S2  | Davra: connector interfeysi + Sellzen adapteri + avto-to‘ldirish             | Davra             | Admin "to‘ldirish" tugmasi               |
| S3  | Webhook hodisalari → hisobotlar, kabinet, reconcile kartasi                  | Davra             | Homiy natijani ko‘radi                   |
| S4  | E2E: g‘olib → kod → Sellzen → webhook → "Ishlatildi"                         | Ikkalasi          | Qabul mezoni TZ 13.3                     |

## 3. Admin panel auditi

### 3.1. Tushunarlilik (atamalar) — **eng muhim kamchilik**

Foydalanuvchi ko‘radigan matnlarda texnik so‘zlar: "North Star", "K-faktor", "Halqa funnellari", "Obyekt/Hodisa" (xom event nomlari: `quiz_created`), "DAU/WAU/MAU", "k koeffitsiyent", "Webhook/HMAC-SHA256", "2FA kod maydoni". Jadvalda `objectType`/`event` qiymatlari tarjimasiz chiqadi.
Tuzatish: har bir ko‘rsatkichga oddiy nom + "Bu nima?" izohi + yaxshi/yomon diapazon (TZ 11.1 maqsadlari bilan, masalan "K-faktor 0,8 dan yuqori bo‘lsa — o‘sish reklamasiz davom etadi"); event nomlari lug‘ati (`docs/events.md` asosida) uz/ru/en; sovrin sozlamalarida "k koeffitsiyent" o‘rniga "Bugungi limit formulasi" va misol ("500 faol o‘yinchi × 2% = 10 ta").

### 3.2. Boshqaruv paneli (Dashboard)

Bor: 11 ta raqam + manbalar bari. Yo‘q (TZ 8.2.1 talab qiladi): sana/o‘yin/homiy/kampaniya/til/hudud **filtrlari**; oldingi davr bilan taqqoslash (↑↓%); chiziqli grafik; K-faktor, halqa konversiyasi, faol kampaniyalar, bugungi daromad, sovrin zaxirasi (faqat shikoyatlar bor). "Diqqat talab qiladigan ishlar" bloki yo‘q (ochiq shikoyat, zaxira tugayapti, muddati o‘tgan hisob, ishlamayotgan webhook).

### 3.3. Hisobotlar (TZ 11.2)

Bor: auditoriya/viral/o‘yin/retention (bitta sahifa, bitta CSV). Yo‘q: **Reklama, Sovrinlar, Moliya, Moderatsiya, Savol sifati, Reklamaning o‘sishga ta’siri, Daraja/viloyat** hisobotlari; Excel eksport (kutubxona tasdiqlanmagan, Q65); sana oralig‘i faqat 7/14/30/90 tugma; jadvallarda sahifalash yo‘q (`status-audit.md`).

### 3.4. Sovrin va moliya

- Sovrin: tahrirlash/bekor qilish/"ishlatildi" tugmalari UI'da yo‘q (API bor); g‘olib tasdiqlash navbati yo‘q (Q71); yangi Telegram akkaunt tekshiruvi yo‘q (TZ 7.5).
- Moliya: qaytarish, QQS, PDF hisob-faktura yo‘q (Q62); kampaniya bo‘yicha sof hissa va pullik broadcast xarajati hisobotda yo‘q; daromad grafigi yo‘q.
- Homiy kabineti: hujjat/kreativ yuklash yo‘q (Q61), Sovrinlar bo‘limida "berildi/ishlatildi/muddati o‘tdi" voronkasi yo‘q.

### 3.5. Chuqur boshqaruv va kuzatuv

Yo‘q: **tizim salomatligi sahifasi** (navbatlar, worker kechikishi, bot xatolari, 429/`retry_after`, webhook muvaffaqiyatsizliklari), backup holati (TZ 8.2.13), **ogohlantirishlar markazi** (hozir faqat audit qatori, Q55), rol tahrirlash UI, kunlik/haftalik avtomatik hisobot (Telegram/email), Sentry va PostHog brauzer SDK, yuk testlari (k6).
Bor va yaxshi: audit, 2FA, rollar/permission, CSV import/eksport, broadcast hisoboti.

### 3.6. Ustuvorlik

| Daraja                        | Ish                                                                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0 (ishga tushirishdan oldin) | Sellzen S0–S4; atamalarni soddalashtirish + izohlar; Dashboard "Diqqat talab qiladi" bloki va filtrlari; sovrin tahrirlash/bekor/g‘olib tasdiqlash tugmalari; webhook/navbat salomatligi sahifasi |
| P1                            | Sovrinlar, Moliya, Reklama hisobotlari (grafik bilan); Excel eksport (kutubxona so‘raladi); sahifalash; rol tahrirlash; ogohlantirishlar markazi                                                  |
| P2                            | Savol sifati, o‘sishga ta’sir, daraja/viloyat hisobotlari; avto-digest; Sentry/PostHog; qaytarish/QQS/PDF hisob-faktura                                                                           |

## 4. Asboblar (skill/plagin/konnektor) — halol holat

- Foydalanishga yaroqli: `dataviz` (grafik palitra va qoidalari — admin grafiklari uchun), `xlsx` (Excel hisobot namunalari), `finance`, `small-business:report-builder`, `marketing:performance-report`, `design:*`/Figma (admin dizayn maketi), Railway MCP (joriy deploy holatini tekshirish — hujjatda "qayta tekshirilmagan").
- Ulanmadi: bio-research, Ahrefs, Amplitude/Pendo, Supermetrics va boshqa ~40 konnektor proksi tomonidan bloklangan (403); `finance:bigquery` avtorizatsiya xatosi. Bular Davra uchun zarur emas; PostHog/Amplitude kerak bo‘lsa, ulash uchun tarmoq ruxsati kerak.
- **Excel**: loyiha qoidasi bo‘yicha yangi kutubxonani egasi tasdiqlashi shart. Tavsiya: `exceljs` (faqat server eksport uchun). Tasdiq so‘raladi.

## 5. Egasidan kerakli qarorlar

1. Sellzen tarif xaritasi (Starter/Premium/VIP → qaysi Sellzen reja/kun/ovoz daqiqasi)?
2. Sellzen.ai repo'ga o‘zgartirish kiritishga ruxsat (partner API, webhook, deep-link)? Hozir u repo men uchun faqat o‘qish rejimida.
3. `exceljs` kutubxonasini tasdiqlaysizmi?
4. Sellzen'dan kunlik/umumiy bepul foydalanish limiti (xarajat qopqog‘i).
5. Boshqa Claude Code sessiyasi bilan kelishuv: P0 ishlar `claude/busy-euler-o1maa1` da bajariladimi yoki shu filialdami (konfliktni oldini olish uchun).

## 6. Egasining qarorlari (2026-12-08) va holat

1. Sellzen'da Starter, Premium va VIP tariflari bor; faqat muddatlar to'g'ri berilishi kerak. Ichki nomlar: Starter=`general`, Premium=`all`, VIP=`premium`.
2. Sellzen.ai ga o'zgartirish kiritishga ruxsat berildi.
3. `exceljs` tasdiqlandi (faqat server eksport uchun).
4. Sellzen tariflarida kunlik/oylik chegaralar bor, kod olgan foydalanuvchi shu tarif chegarasida ishlaydi. Davra'dan **istalgan** foydalanuvchiga kod berilmaydi: faqat platformaga munosib foyda keltirgan foydalanuvchiga. Faqat mini-o'yin yutug'i kod olish uchun yetarli emas. Kimga va qanday shartda berilishi alohida o'ylab chiqiladi (ochiq savol).
5. Boshqa Claude sessiyasi admin panel va integratsiya bilan ishlamaydi, to'qnashuv yo'q.

**Bajarildi (Sellzen.ai, draft PR #316):** partner API, tarif kodlari, imzolangan webhook, `?promo=` havolasi, kunlik qopqoq. Tafsilot: Sellzen repo `docs/DAVRA_PARTNER.md`.

**Qoldi (Davra tomoni, S2/S3):** `SponsorConnector` + Sellzen adapteri (partiya olish, avto-to'ldirish), `deepLinkTemplate` = `https://sellzen.uz/?promo={code}&utm_source=davra#/pricing`, webhook sirini sovringa o'rnatish, reconcile kartasi, **sovrin berish siyosati** (kim va qachon kod oladi — mini-o'yin yutug'idan alohida qoidalar).

**Yangilanish (2026-12-08, oxiri):** adapter, avto-to'ldirish, webhook sirini o'rnatish, reconcile kartasi, ogohlantirishlar markazi, g'olib tasdig'i navbati va qo'shimcha hisobotlar bajarildi. Egasining qaroriga qolganlar: PDF hisob-faktura va QQS/qaytarish (Q62), Sentry/PostHog, k6, fayl yuklash (Q61), Instagram taklifi, reklama tarmog'i ta'siri (Q13).
