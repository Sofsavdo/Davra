import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminGuard, Permissions } from './admin.guard';

class AuditQueryDto {
  @IsOptional() @IsIn(['audit', 'security']) kind?: 'audit' | 'security';
  @IsOptional() @IsString() @MaxLength(96) action?: string;
  @IsOptional() @IsString() @MaxLength(64) targetId?: string;
  @IsOptional() @IsString() @MaxLength(254) actor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @IsString() @MaxLength(40) before?: string;
}

/** Audit log, security events and login history (TZ 8.2.13). Read-only. */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('audit-logs')
  @Permissions('audit.read')
  async list(@Query() q: AuditQueryDto) {
    const limit = q.limit ?? 50;
    const rows = await this.prisma.auditLog.findMany({
      where: {
        kind: q.kind,
        action: q.action ? { contains: q.action } : undefined,
        targetId: q.targetId,
        actorEmail: q.actor ? { contains: q.actor.toLowerCase() } : undefined,
        createdAt: q.before ? { lt: new Date(q.before) } : undefined,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return { items: rows, next: rows.length === limit ? rows[rows.length - 1]!.createdAt : null };
  }

  @Get('login-events')
  @Permissions('audit.read')
  async logins(@Query() q: AuditQueryDto) {
    const limit = q.limit ?? 50;
    const rows = await this.prisma.adminLoginEvent.findMany({
      where: { createdAt: q.before ? { lt: new Date(q.before) } : undefined },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return { items: rows, next: rows.length === limit ? rows[rows.length - 1]!.createdAt : null };
  }
}
