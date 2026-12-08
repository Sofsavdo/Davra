import {
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminGuard, CurrentAdmin, Permissions } from '../admin/admin.guard';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { UploadsService, uploadUrl } from './uploads.service';

class FileQueryDto {
  @IsOptional() @IsString() @MaxLength(200) filename?: string;
}

/**
 * Files (Q61). The file is the raw request body (no multipart): `POST ...?filename=logo.png`.
 * Creative images are public once uploaded (they are shown in ads); contracts are never public.
 */
@ApiTags('uploads')
@Controller()
export class UploadsController {
  constructor(
    private readonly uploads: UploadsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** A sponsor uploads a creative image for its campaign. */
  @Post('cabinet/uploads/creative')
  @HttpCode(201)
  @UseGuards(AdminGuard)
  @Permissions('cabinet.orders')
  async creative(
    @CurrentAdmin() admin: AdminPrincipal,
    @Query() q: FileQueryDto,
    @Req() req: AdminRequest,
  ) {
    if (!admin.sponsorId) throw new ForbiddenException({ code: 'NOT_A_SPONSOR', message: 'No' });
    const upload = await this.uploads.save({
      kind: 'creative_image',
      sponsorId: admin.sponsorId,
      createdBy: admin.id,
      filename: q.filename ?? 'image',
      body: req.body,
    });
    return { id: upload.id, url: uploadUrl(upload.id), size: upload.size, mime: upload.mime };
  }

  /** Staff attach the signed contract (PDF) to a sponsor. */
  @Post('admin/sponsors/:id/contract')
  @HttpCode(201)
  @UseGuards(AdminGuard)
  @Permissions('sponsors.write')
  async contract(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: FileQueryDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const sponsor = await this.prisma.sponsor.findUnique({ where: { id }, select: { id: true } });
    if (!sponsor) throw new NotFoundException({ code: 'SPONSOR_NOT_FOUND', message: 'Not found' });
    const upload = await this.uploads.save({
      kind: 'contract',
      sponsorId: id,
      createdBy: admin.id,
      filename: q.filename ?? 'contract.pdf',
      body: req.body,
    });
    await this.prisma.sponsor.update({
      where: { id },
      data: { contractFile: `upload:${upload.id}` },
    });
    await this.audit.record(req, {
      action: 'sponsor.contract_upload',
      targetType: 'sponsor',
      targetId: id,
      after: { uploadId: upload.id, size: upload.size },
    });
    return { id: upload.id, size: upload.size };
  }

  /** Public: creative images only. Long cache, never sniffed or executed. */
  @Get('uploads/:id')
  async image(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    const { upload, bytes } = await this.uploads.read(id);
    if (upload.kind !== 'creative_image') {
      throw new NotFoundException({ code: 'FILE_NOT_FOUND', message: 'Not found' });
    }
    res
      .setHeader('Content-Type', upload.mime)
      .setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      .setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
      .setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      .end(bytes);
  }

  /** Staff, or the owning sponsor, download a contract. */
  @Get('admin/uploads/:id')
  @UseGuards(AdminGuard)
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Res() res: Response,
  ): Promise<void> {
    const { upload, bytes } = await this.uploads.read(id);
    const staff = admin.permissions.has('sponsors.read');
    const owner = admin.sponsorId !== null && admin.sponsorId === upload.sponsorId;
    if (!staff && !owner) {
      throw new NotFoundException({ code: 'FILE_NOT_FOUND', message: 'Not found' });
    }
    res
      .setHeader('Content-Type', upload.mime)
      .setHeader('Content-Disposition', `attachment; filename="${upload.filename}"`)
      .setHeader('Cache-Control', 'private, no-store')
      .end(bytes);
  }
}
