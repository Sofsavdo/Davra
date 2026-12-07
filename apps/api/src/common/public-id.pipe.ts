import { isPublicId } from '@davra/shared';
import { NotFoundException, type PipeTransform } from '@nestjs/common';

/** Route param guard for 10-char public ids; anything else is simply "not found". */
export class PublicIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isPublicId(value))
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    return value;
  }
}
