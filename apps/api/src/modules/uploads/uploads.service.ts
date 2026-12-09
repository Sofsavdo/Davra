import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type EnvVars } from '../../config/env';
import { type Upload, type UploadKind } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES, sniffFile } from './file-sniff';

/** Public path of a stored creative image; this is what a campaign's `imageUrl` holds. */
export const uploadUrl = (id: string): string => `/api/v1/uploads/${id}`;
export const UPLOAD_URL_RE = /^\/api\/v1\/uploads\/([0-9a-f-]{36})$/;

/**
 * Files for the sponsor cabinet (TZ 5.4, Q61). Bytes go to a directory on the storage volume
 * (`UPLOAD_DIR`); the database keeps the checked facts. A file is accepted only when its first bytes
 * match an allowed type and it is small enough; SVG and anything executable are refused.
 */
@Injectable()
export class UploadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  private get dir(): string {
    return this.config.get('UPLOAD_DIR', { infer: true });
  }

  async save(input: {
    kind: UploadKind;
    sponsorId: string | null;
    createdBy: string | null;
    filename: string;
    body: unknown;
  }): Promise<Upload> {
    if (!Buffer.isBuffer(input.body) || input.body.length === 0) {
      throw new BadRequestException({
        code: 'FILE_EMPTY',
        message: 'Send the file as the request body',
      });
    }
    const limit = input.kind === 'contract' ? MAX_DOCUMENT_BYTES : MAX_IMAGE_BYTES;
    if (input.body.length > limit) {
      throw new PayloadTooLargeException({
        code: 'FILE_TOO_LARGE',
        message: `At most ${limit / (1024 * 1024)} MB`,
      });
    }
    const type = sniffFile(input.body);
    const allowed =
      input.kind === 'contract'
        ? type?.mime === 'application/pdf'
        : type !== null && type.mime !== 'application/pdf';
    if (!type || !allowed) {
      throw new BadRequestException({
        code: 'FILE_TYPE',
        message: input.kind === 'contract' ? 'Only PDF files' : 'Only PNG, JPEG or WebP images',
      });
    }
    const storageKey = `${randomBytes(16).toString('hex')}.${type.ext}`;
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, storageKey), input.body, { flag: 'wx', mode: 0o640 });
    return this.prisma.upload.create({
      data: {
        kind: input.kind,
        sponsorId: input.sponsorId,
        createdBy: input.createdBy,
        filename: input.filename.replace(/[^\w.\- ]+/g, '_').slice(0, 200) || 'file',
        mime: type.mime,
        size: input.body.length,
        sha256: createHash('sha256').update(input.body).digest('hex'),
        storageKey,
      },
    });
  }

  async read(id: string): Promise<{ upload: Upload; bytes: Buffer }> {
    const upload = await this.prisma.upload.findUnique({ where: { id } });
    if (!upload) throw new NotFoundException({ code: 'FILE_NOT_FOUND', message: 'Not found' });
    try {
      return { upload, bytes: await readFile(join(this.dir, upload.storageKey)) };
    } catch {
      throw new NotFoundException({ code: 'FILE_NOT_FOUND', message: 'Not found' });
    }
  }

  /** A campaign image must be one of this sponsor's own uploads, or a plain https link. */
  async assertImageOwned(imageUrl: string, sponsorId: string): Promise<void> {
    const match = UPLOAD_URL_RE.exec(imageUrl);
    if (!match) return;
    const upload = await this.prisma.upload.findUnique({
      where: { id: match[1] },
      select: { kind: true, sponsorId: true },
    });
    if (!upload || upload.kind !== 'creative_image' || upload.sponsorId !== sponsorId) {
      throw new BadRequestException({ code: 'IMAGE_NOT_YOURS', message: 'Unknown image' });
    }
  }
}
