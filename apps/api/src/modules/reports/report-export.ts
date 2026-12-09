import ExcelJS from 'exceljs';
import { type ColType, type Report } from './reports.service';

type Lang = 'uz' | 'ru' | 'en';

const TITLES: Record<Report['kind'], Record<Lang, string>> = {
  prizes: { uz: 'Sovrinlar hisoboti', ru: 'Отчёт по призам', en: 'Prizes report' },
  ads: { uz: 'Reklama hisoboti', ru: 'Отчёт по рекламе', en: 'Advertising report' },
  finance: { uz: 'Moliya hisoboti', ru: 'Финансовый отчёт', en: 'Finance report' },
  moderation: { uz: 'Moderatsiya hisoboti', ru: 'Отчёт по модерации', en: 'Moderation report' },
  quality: { uz: 'Savol sifati hisoboti', ru: 'Качество вопросов', en: 'Question quality report' },
  levels: { uz: 'Darajalar hisoboti', ru: 'Отчёт по уровням', en: 'Levels report' },
  regions: { uz: 'Viloyatlar hisoboti', ru: 'Отчёт по регионам', en: 'Regions report' },
  growth: { uz: 'O‘sish hisoboti', ru: 'Отчёт по росту', en: 'Growth report' },
  viral: { uz: 'Viral halqa', ru: 'Вирусный цикл', en: 'Viral loop' },
  adimpact: {
    uz: 'Reklama tarmog‘i ta’siri',
    ru: 'Влияние рекламной сети',
    en: 'Ad network impact',
  },
};

/** Column headers in plain words, one dictionary per language (the panel uses its own i18n files). */
const HEAD: Record<string, Record<Lang, string>> = {
  prize: { uz: 'Sovrin', ru: 'Приз', en: 'Prize' },
  sponsor: { uz: 'Homiy', ru: 'Спонсор', en: 'Sponsor' },
  stock: { uz: 'Omborda', ru: 'На складе', en: 'In stock' },
  handed: {
    uz: 'Berilgan (ishlatilmagan)',
    ru: 'Выдано (не использовано)',
    en: 'Given (not used)',
  },
  redeemed: { uz: 'Ishlatilgan', ru: 'Использовано', en: 'Used' },
  expired: { uz: 'Muddati o‘tgan', ru: 'Истёк срок', en: 'Expired' },
  revoked: { uz: 'Bekor qilingan', ru: 'Отозвано', en: 'Revoked' },
  usedRate: { uz: 'Ishlatilish ulushi, %', ru: 'Доля использования, %', en: 'Used share, %' },
  campaign: { uz: 'Kampaniya', ru: 'Кампания', en: 'Campaign' },
  format: { uz: 'Format', ru: 'Формат', en: 'Format' },
  status: { uz: 'Holat', ru: 'Статус', en: 'Status' },
  impressions: { uz: 'Ko‘rsatildi', ru: 'Показы', en: 'Shown' },
  clicks: { uz: 'Bosildi', ru: 'Клики', en: 'Clicked' },
  ctr: { uz: 'Bosilish ulushi, %', ru: 'Доля кликов, %', en: 'Click share, %' },
  priceUzs: { uz: 'Narxi, so‘m', ru: 'Цена, сум', en: 'Price, UZS' },
  invoiced: { uz: 'Hisob-faktura, so‘m', ru: 'Выставлено, сум', en: 'Invoiced, UZS' },
  paid: { uz: 'To‘langan, so‘m', ru: 'Оплачено, сум', en: 'Paid, UZS' },
  debt: { uz: 'Qarz, so‘m', ru: 'Долг, сум', en: 'Debt, UZS' },
  overdue: { uz: 'Muddati o‘tgan qarz, so‘m', ru: 'Просрочено, сум', en: 'Overdue, UZS' },
  reason: { uz: 'Sabab', ru: 'Причина', en: 'Reason' },
  reports: { uz: 'Shikoyatlar', ru: 'Жалобы', en: 'Reports' },
  targets: { uz: 'Turli obyektlar', ru: 'Разных объектов', en: 'Different items' },
  question: { uz: 'Savol', ru: 'Вопрос', en: 'Question' },
  lang: { uz: 'Til', ru: 'Язык', en: 'Language' },
  section: { uz: 'Bo‘lim', ru: 'Раздел', en: 'Section' },
  answers: { uz: 'Javoblar', ru: 'Ответы', en: 'Answers' },
  correctRate: { uz: 'To‘g‘ri topish ulushi, %', ru: 'Доля верных, %', en: 'Correct share, %' },
  flag: { uz: 'Baho', ru: 'Оценка', en: 'Verdict' },
  level: { uz: 'Daraja', ru: 'Уровень', en: 'Level' },
  users: { uz: 'Odamlar', ru: 'Люди', en: 'People' },
  share: { uz: 'Ulushi, %', ru: 'Доля, %', en: 'Share, %' },
  region: { uz: 'Viloyat', ru: 'Регион', en: 'Region' },
  newUsers: { uz: 'Yangi', ru: 'Новые', en: 'New' },
  activeWeek: { uz: 'Haftada faol', ru: 'Активны за неделю', en: 'Active this week' },
  source: { uz: 'Manba', ru: 'Источник', en: 'Source' },
  returned: { uz: 'Qaytganlar', ru: 'Вернулись', en: 'Came back' },
  group: { uz: 'Guruh', ru: 'Группа', en: 'Group' },
  activeRate: { uz: 'Faol ulushi, %', ru: 'Доля активных, %', en: 'Active share, %' },
  plays: { uz: 'O‘yinlar', ru: 'Игры', en: 'Plays' },
  step: { uz: 'Qadam', ru: 'Шаг', en: 'Step' },
  people: { uz: 'Odamlar / testlar', ru: 'Люди / тесты', en: 'People / tests' },
  rate: {
    uz: 'Javob berganlardan ulushi, %',
    ru: 'Доля ответивших, %',
    en: 'Share of those who answered, %',
  },
  returnRate: { uz: 'Qaytish ulushi, %', ru: 'Доля вернувшихся, %', en: 'Came-back share, %' },
};

const TOTAL: Record<Lang, string> = { uz: 'Jami', ru: 'Итого', en: 'Total' };

const head = (key: string, lang: Lang) => HEAD[key]?.[lang] ?? key;

/** An .xlsx workbook with one sheet: bold header, number formats, totals row. */
export async function reportToXlsx(report: Report, lang: Lang): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(TITLES[report.kind][lang].slice(0, 31));
  const fmt: Record<ColType, string | undefined> = {
    text: undefined,
    int: '#,##0',
    uzs: '#,##0',
    pct: '0.0',
  };
  ws.columns = report.columns.map((c) => ({
    header: head(c.key, lang),
    key: c.key,
    width: c.type === 'text' ? 28 : 18,
    style: fmt[c.type] ? { numFmt: fmt[c.type] } : {},
  }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const row of report.rows) ws.addRow(row);
  if (report.totals) {
    const total = ws.addRow({
      [report.columns[0]!.key]: TOTAL[lang],
      ...report.totals,
    });
    total.font = { bold: true };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function reportToRows(report: Report, lang: Lang): (string | number)[][] {
  const out: (string | number)[][] = [report.columns.map((c) => head(c.key, lang))];
  for (const r of report.rows) out.push(report.columns.map((c) => r[c.key] ?? ''));
  if (report.totals) {
    out.push(report.columns.map((c, i) => (i === 0 ? TOTAL[lang] : (report.totals![c.key] ?? ''))));
  }
  return out;
}
