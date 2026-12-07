import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { evaluateQuestion, type QualityReport } from './question-quality';

export interface QuestionQualityRow extends QualityReport {
  id: string;
  groupKey: string;
  lang: string;
  section: string;
}

/**
 * Question quality job (TZ 4.1, 11.2). Retired questions are no longer given to new quizzes but
 * stay in existing ones (the foreign key is untouched).
 */
@Injectable()
export class QuestionQualityService {
  private readonly logger = new Logger(QuestionQualityService.name);

  constructor(private readonly prisma: PrismaService) {}

  async report(): Promise<QuestionQualityRow[]> {
    const rows = await this.prisma.bizQuestion.findMany({
      where: { status: 'active' },
      select: {
        id: true,
        groupKey: true,
        lang: true,
        section: true,
        authorPicks: true,
        friendAnswers: true,
        friendCorrect: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      groupKey: r.groupKey,
      lang: r.lang,
      section: r.section,
      ...evaluateQuestion(r),
    }));
  }

  /** Retires questions that fail the rule; returns the report for out-of-range monitoring. */
  // TODO(TZ 4.1): schedule nightly on the BullMQ worker entrypoint (M3) and show the report in /admin (M5).
  async run(now = new Date()): Promise<{ retired: number; outOfRange: QuestionQualityRow[] }> {
    const report = await this.report();
    const toRetire = report.filter((r) => r.verdict.startsWith('retire_'));
    for (const row of toRetire) {
      await this.prisma.bizQuestion.updateMany({
        where: { id: row.id, status: 'active' },
        data: { status: 'retired', retiredAt: now, retiredReason: row.verdict },
      });
    }
    if (toRetire.length > 0) this.logger.log(`retired ${toRetire.length} questions`);
    return {
      retired: toRetire.length,
      outOfRange: report.filter((r) => r.outOfRange && !r.verdict.startsWith('retire_')),
    };
  }
}
