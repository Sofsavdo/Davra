import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface ShareEventInput {
  objectType: string;
  objectId: string;
  event: string;
  userId?: string;
  refUserId?: string;
  src?: string;
}

/**
 * Share funnel journal (TZ 2.2, 13.1.6): every `ref` and `src` lands here so K-factor and
 * loop conversion can be computed. Analytics must never break the product flow, so a failed
 * write is logged and swallowed.
 */
@Injectable()
export class ShareEventsService {
  private readonly logger = new Logger(ShareEventsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(input: ShareEventInput): Promise<void> {
    try {
      await this.prisma.shareEvent.create({
        data: {
          objectType: input.objectType,
          objectId: input.objectId,
          event: input.event,
          userId: input.userId ?? null,
          refUserId: input.refUserId ?? null,
          src: input.src ?? null,
        },
      });
    } catch (error) {
      this.logger.warn(`share event not recorded: ${(error as Error).message}`);
    }
  }

  async userIdByPublicId(publicId: string | undefined): Promise<string | undefined> {
    if (!publicId) return undefined;
    const user = await this.prisma.user.findUnique({ where: { publicId }, select: { id: true } });
    return user?.id;
  }
}
