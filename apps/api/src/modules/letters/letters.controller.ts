import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  AuthGuard,
  CurrentUser,
  OptionalAuthGuard,
  ViewerUser,
} from '../../common/auth/auth.guard';
import { PublicIdPipe } from '../../common/public-id.pipe';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import {
  BlockDto,
  BlockedUserDto,
  InboxDto,
  LetterBoxDto,
  LetterSentDto,
  PublicLetterBoxDto,
  ReportDto,
  UpdateLetterBoxDto,
  WriteLetterDto,
} from './letters.dto';
import { ModerationService } from '../moderation/moderation.service';
import { LettersService } from './letters.service';

@ApiTags('letters')
@Controller()
export class LettersController {
  constructor(private readonly letters: LettersService) {}

  @Get('letter-boxes/me')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: LetterBoxDto })
  myBox(@CurrentUser() user: AuthUser): Promise<LetterBoxDto> {
    return this.letters.getMyBox(user.id);
  }

  @Put('letter-boxes/me')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'letters.box', limit: 30, windowSec: 3600, by: 'user' })
  @ApiBearerAuth()
  @ApiOkResponse({ type: LetterBoxDto, description: 'Unlock rule and who may write (TZ 4.2, 7.1)' })
  updateBox(@CurrentUser() user: AuthUser, @Body() dto: UpdateLetterBoxDto): Promise<LetterBoxDto> {
    return this.letters.updateBox(user.id, dto);
  }

  @Get('letter-boxes/:publicId')
  @UseGuards(OptionalAuthGuard)
  @ApiOkResponse({
    type: PublicLetterBoxDto,
    description: 'Public: the write screen needs no login',
  })
  publicBox(
    @Param('publicId', PublicIdPipe) publicId: string,
    @ViewerUser() viewer?: AuthUser,
  ): Promise<PublicLetterBoxDto> {
    return this.letters.getPublicBox(publicId, viewer?.id);
  }

  @Post('letter-boxes/:publicId/letters')
  @HttpCode(201)
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'letters.write', limit: 20, windowSec: 3600, by: 'user' })
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: LetterSentDto })
  async write(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
    @Body() dto: WriteLetterDto,
  ): Promise<LetterSentDto> {
    await this.letters.write(user.id, publicId, dto);
    return { sent: true };
  }

  @Get('me/letters')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    type: InboxDto,
    description: 'Locked letters carry only the words revealed so far',
  })
  inbox(@CurrentUser() user: AuthUser): Promise<InboxDto> {
    return this.letters.inbox(user.id);
  }

  @Delete('me/letters/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: 'The recipient removes a letter from the box' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.letters.remove(user.id, id);
  }

  @Post('me/letters/:id/report')
  @HttpCode(204)
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'letters.report', limit: 60, windowSec: 3600, by: 'user' })
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: '3 reports hide the letter (TZ 7.1)' })
  async report(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportDto,
  ): Promise<void> {
    await this.letters.report(user.id, id, dto.reason);
  }

  @Post('me/letters/:id/block-author')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: 'Blocks the author without revealing who it is' })
  async blockAuthor(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.letters.blockAuthor(user.id, id);
  }
}

@ApiTags('moderation')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('blocks')
export class BlocksController {
  constructor(private readonly moderation: ModerationService) {}

  @Get()
  @ApiOkResponse({ type: [BlockedUserDto] })
  list(@CurrentUser() user: AuthUser): Promise<BlockedUserDto[]> {
    return this.moderation.listBlocked(user.id);
  }

  @Post()
  @HttpCode(204)
  @RateLimit({ name: 'blocks.add', limit: 60, windowSec: 3600, by: 'user' })
  @UseGuards(RateLimitGuard)
  @ApiNoContentResponse()
  async block(@CurrentUser() user: AuthUser, @Body() dto: BlockDto): Promise<void> {
    await this.moderation.block(user.id, dto.publicId);
  }

  @Delete(':publicId')
  @HttpCode(204)
  @ApiNoContentResponse()
  async unblock(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
  ): Promise<void> {
    await this.moderation.unblock(user.id, publicId);
  }
}
