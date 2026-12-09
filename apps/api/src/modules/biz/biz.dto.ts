import { LOCALES, QUIZ_MAX_QUESTIONS, QUIZ_MIN_QUESTIONS, QUIZ_OPTION_COUNT } from '@davra/shared';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreateQuizDto {
  @ApiProperty({
    minimum: QUIZ_MIN_QUESTIONS,
    maximum: QUIZ_MAX_QUESTIONS,
    description: '10 ("fast, 1 minute"), 15, 20 or any number in 10–30',
  })
  @IsInt()
  @Min(QUIZ_MIN_QUESTIONS)
  @Max(QUIZ_MAX_QUESTIONS)
  questionCount!: number;

  @ApiPropertyOptional({
    enum: LOCALES,
    description: 'Language of the questions; defaults to the profile language',
  })
  @IsOptional()
  @IsIn(LOCALES)
  lang?: string;
}

export class SetChoiceDto {
  @ApiProperty({ minimum: 0, maximum: QUIZ_OPTION_COUNT - 1 })
  @IsInt()
  @Min(0)
  @Max(QUIZ_OPTION_COUNT - 1)
  choice!: number;
}

export class SubmitAnswersDto {
  @ApiProperty({ type: [Number], description: 'One option index (0–3) per question, in order' })
  @IsArray()
  @ArrayMinSize(QUIZ_MIN_QUESTIONS)
  @ArrayMaxSize(QUIZ_MAX_QUESTIONS)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(QUIZ_OPTION_COUNT - 1, { each: true })
  choices!: number[];

  @ApiPropertyOptional({ description: 'Client device id (anti-fraud signal only)' })
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/)
  deviceId?: string;

  @ApiPropertyOptional({ description: 'Who shared the link (user public id)' })
  @IsOptional()
  @Matches(/^[0-9A-Za-z]{10}$/)
  ref?: string;

  @ApiPropertyOptional({ description: 'Traffic source (share link `src`)' })
  @IsOptional()
  @Matches(/^[a-z_]{1,32}$/)
  src?: string;
}

export class QuestionOptionDto {
  @ApiProperty() emoji!: string;
  @ApiProperty() label!: string;
}

/** A question as a friend sees it: never contains the author's choice. */
export class PublicQuestionDto {
  @ApiProperty() position!: number;
  @ApiProperty() text!: string;
  @ApiProperty({ type: [QuestionOptionDto] }) options!: QuestionOptionDto[];
}

/** A question as the author sees it while creating or editing. */
export class AuthorQuestionDto extends PublicQuestionDto {
  @ApiProperty() section!: string;
  @ApiPropertyOptional({ type: Number, nullable: true }) authorChoice!: number | null;
}

export class TierProgressDto {
  @ApiProperty({ enum: ['none', 'silver', 'gold', 'diamond'] }) tier!: string;
  @ApiProperty() friendsAnswered!: number;
  @ApiPropertyOptional({ enum: ['silver', 'gold', 'diamond'], nullable: true })
  nextTier!: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) remaining!: number | null;
}

export class AuthorQuizDto {
  @ApiProperty() publicId!: string;
  @ApiProperty({ enum: ['draft', 'published', 'deleted'] }) status!: string;
  @ApiProperty() lang!: string;
  @ApiProperty() questionCount!: number;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Seasonal skin' })
  seasonCode!: string | null;
  @ApiProperty({ type: [AuthorQuestionDto] }) questions!: AuthorQuestionDto[];
  @ApiProperty({ type: TierProgressDto }) progress!: TierProgressDto;
  @ApiPropertyOptional({ type: String, nullable: true }) publishedAt!: string | null;
}

export class QuizSummaryDto {
  @ApiProperty() publicId!: string;
  @ApiProperty({ enum: ['draft', 'published'] }) status!: string;
  @ApiProperty() questionCount!: number;
  @ApiProperty({ type: TierProgressDto }) progress!: TierProgressDto;
  @ApiProperty() createdAt!: string;
}

export class AnsweredQuizDto {
  @ApiProperty() publicId!: string;
  @ApiProperty() authorName!: string;
  @ApiProperty() score!: number;
  @ApiProperty() questionCount!: number;
  @ApiProperty({ description: 'Everyone who answered this quiz' }) total!: number;
  @ApiProperty({ description: "The user's place in the author's leaderboard (1 = top)" })
  rank!: number;
}

export class MyResultDto {
  @ApiProperty() score!: number;
  @ApiProperty() total!: number;
  @ApiProperty() rank!: number;
}

export class QuizSkinDto {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty() accent!: string;
  @ApiProperty({ type: [String], description: 'One piece per friend answer so far (TZ 4.1)' })
  elements!: string[];
}

export class PublicQuizDto {
  @ApiProperty() publicId!: string;
  @ApiProperty() authorName!: string;
  @ApiProperty({ description: 'Author public id (share `ref`)' }) authorPublicId!: string;
  @ApiProperty() lang!: string;
  @ApiProperty() questionCount!: number;
  @ApiProperty() friendsAnswered!: number;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Seasonal skin' })
  seasonCode!: string | null;
  @ApiPropertyOptional({ type: QuizSkinDto, nullable: true })
  skin!: QuizSkinDto | null;
  @ApiProperty() isAuthor!: boolean;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      "Public id of the author's secret-letter box: a friend can write to the author right after the result",
  })
  authorLetterBoxId!: string | null;
  @ApiProperty({ type: [PublicQuestionDto] }) questions!: PublicQuestionDto[];
  @ApiPropertyOptional({
    type: MyResultDto,
    nullable: true,
    description: 'Set if already answered',
  })
  myResult!: MyResultDto | null;
}

export class LeaderboardEntryDto {
  @ApiProperty() rank!: number;
  @ApiProperty() displayName!: string;
  @ApiProperty() score!: number;
  @ApiProperty() isMe!: boolean;
}

export class LeaderboardDto {
  @ApiProperty() total!: number;
  @ApiProperty() questionCount!: number;
  @ApiProperty({ type: [LeaderboardEntryDto] }) entries!: LeaderboardEntryDto[];
}

export class RecapItemDto {
  @ApiProperty() position!: number;
  @ApiProperty() text!: string;
  @ApiProperty({ type: [QuestionOptionDto] }) options!: QuestionOptionDto[];
  @ApiProperty() authorChoice!: number;
  @ApiProperty() myChoice!: number;
  @ApiProperty() hit!: boolean;
}

export class AnswerResultDto extends MyResultDto {
  @ApiProperty() authorName!: string;
  @ApiProperty() friendsAnswered!: number;
}
