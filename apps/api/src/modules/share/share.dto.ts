import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** Events the client may report; create/publish/answer are written by the server itself. */
export const CLIENT_SHARE_EVENTS = ['open', 'share_click', 'story_click', 'copy_link'] as const;
export const SHARE_OBJECT_TYPES = ['quiz', 'letter_box', 'card'] as const;

export class ShareEventDto {
  @ApiProperty({ enum: SHARE_OBJECT_TYPES })
  @IsIn(SHARE_OBJECT_TYPES)
  objectType!: string;

  @ApiProperty({ description: 'Public id of the shared object' })
  @Matches(/^[0-9A-Za-z]{10}$/)
  objectId!: string;

  @ApiProperty({ enum: CLIENT_SHARE_EVENTS })
  @IsIn(CLIENT_SHARE_EVENTS)
  event!: string;

  @ApiPropertyOptional({ description: 'Who shared the link (user public id)' })
  @IsOptional()
  @Matches(/^[0-9A-Za-z]{10}$/)
  ref?: string;

  @ApiPropertyOptional({ description: 'Traffic source or share target' })
  @IsOptional()
  @Matches(/^[a-z_]{1,32}$/)
  src?: string;
}

/** How the web builds bot share links (TZ 3.2). */
export class ShareConfigDto {
  @ApiProperty({ example: 'Davra_robot', description: 'Bot username, without @' })
  bot!: string;

  @ApiProperty({ description: 'Main Mini App is on: links use `?startapp=` (one tap)' })
  mainApp!: boolean;
}

/** A Mini App share of a card picture with a caption and a link under it (Bot API 8.0). */
export class PreparedShareDto {
  @ApiProperty({ description: 'Public id of the quiz whose card is sent' })
  @Matches(/^[0-9A-Za-z]{10}$/)
  quizId!: string;

  @ApiProperty({ description: 'Invitation text above the link' })
  @IsString()
  @MaxLength(400)
  text!: string;

  @ApiProperty({ description: 'The bot link (https://t.me/<bot>...) shown under the text' })
  @IsString()
  @MaxLength(512)
  url!: string;

  @ApiProperty({ description: 'Label of the button under the picture' })
  @IsString()
  @MaxLength(64)
  button!: string;
}

export class PreparedShareResultDto {
  @ApiProperty({ description: 'Pass to Telegram.WebApp.shareMessage()' })
  id!: string;
}
