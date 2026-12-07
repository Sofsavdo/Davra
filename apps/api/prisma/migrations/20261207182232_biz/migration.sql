-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('active', 'retired', 'draft');

-- CreateEnum
CREATE TYPE "QuizStatus" AS ENUM ('draft', 'published', 'deleted');

-- AlterTable
-- Backfill short public ids for existing users (hex is a subset of the base62 alphabet).
ALTER TABLE "users" ADD COLUMN "public_id" VARCHAR(10);
UPDATE "users" SET "public_id" = substr(md5(gen_random_uuid()::text), 1, 10) WHERE "public_id" IS NULL;
ALTER TABLE "users" ALTER COLUMN "public_id" SET NOT NULL;

-- CreateTable
CREATE TABLE "seasons" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "seasons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_bank" (
    "id" UUID NOT NULL,
    "group_key" VARCHAR(64) NOT NULL,
    "lang" VARCHAR(8) NOT NULL,
    "section" VARCHAR(32) NOT NULL,
    "season_id" UUID,
    "text" VARCHAR(200) NOT NULL,
    "options" JSONB NOT NULL,
    "status" "QuestionStatus" NOT NULL DEFAULT 'active',
    "author_picks" INTEGER[] DEFAULT ARRAY[0, 0, 0, 0]::INTEGER[],
    "friend_answers" INTEGER NOT NULL DEFAULT 0,
    "friend_correct" INTEGER NOT NULL DEFAULT 0,
    "retired_at" TIMESTAMPTZ(3),
    "retired_reason" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "question_bank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quizzes" (
    "id" UUID NOT NULL,
    "public_id" VARCHAR(10) NOT NULL,
    "author_id" UUID NOT NULL,
    "lang" VARCHAR(8) NOT NULL,
    "season_id" UUID,
    "question_count" INTEGER NOT NULL,
    "status" "QuizStatus" NOT NULL DEFAULT 'draft',
    "friends_answered" INTEGER NOT NULL DEFAULT 0,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quizzes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_questions" (
    "id" UUID NOT NULL,
    "quiz_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "question_id" UUID NOT NULL,
    "author_choice" SMALLINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quiz_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_answers" (
    "id" UUID NOT NULL,
    "quiz_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "choices" INTEGER[],
    "score" INTEGER NOT NULL,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quiz_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "share_events" (
    "id" UUID NOT NULL,
    "object_type" VARCHAR(32) NOT NULL,
    "object_id" VARCHAR(10) NOT NULL,
    "event" VARCHAR(32) NOT NULL,
    "src" VARCHAR(32),
    "ref_user_id" UUID,
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_events_pkey" PRIMARY KEY ("id","created_at")
) PARTITION BY RANGE ("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "seasons_code_key" ON "seasons"("code");

-- CreateIndex
CREATE INDEX "seasons_starts_at_ends_at_idx" ON "seasons"("starts_at", "ends_at");

-- CreateIndex
CREATE INDEX "question_bank_lang_status_section_idx" ON "question_bank"("lang", "status", "section");

-- CreateIndex
CREATE UNIQUE INDEX "question_bank_group_key_lang_key" ON "question_bank"("group_key", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "quizzes_public_id_key" ON "quizzes"("public_id");

-- CreateIndex
CREATE INDEX "quizzes_author_id_created_at_idx" ON "quizzes"("author_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_questions_quiz_id_position_key" ON "quiz_questions"("quiz_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_questions_quiz_id_question_id_key" ON "quiz_questions"("quiz_id", "question_id");

-- CreateIndex
CREATE INDEX "quiz_answers_quiz_id_score_created_at_idx" ON "quiz_answers"("quiz_id", "score" DESC, "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_answers_quiz_id_user_id_key" ON "quiz_answers"("quiz_id", "user_id");

-- CreateIndex
CREATE INDEX "share_events_object_type_object_id_event_idx" ON "share_events"("object_type", "object_id", "event");

-- CreateIndex
CREATE UNIQUE INDEX "users_public_id_key" ON "users"("public_id");

-- AddForeignKey
ALTER TABLE "question_bank" ADD CONSTRAINT "question_bank_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "seasons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "seasons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "question_bank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- share_events is range-partitioned by month (TZ 9.3). A default partition catches anything
-- outside the pre-created months; the analytics module (M10) creates future partitions.
CREATE TABLE "share_events_default" PARTITION OF "share_events" DEFAULT;
DO $$
DECLARE
  month_start date := date_trunc('month', now())::date;
  i int;
BEGIN
  FOR i IN 0..12 LOOP
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS %I PARTITION OF "share_events" FOR VALUES FROM (%L) TO (%L)',
      'share_events_' || to_char(month_start + (i || ' month')::interval, 'YYYYMM'),
      month_start + (i || ' month')::interval,
      month_start + ((i + 1) || ' month')::interval
    );
  END LOOP;
END $$;

-- Quality counters can never go below zero.
ALTER TABLE "question_bank"
  ADD CONSTRAINT "question_bank_counters_check" CHECK ("friend_answers" >= 0 AND "friend_correct" >= 0 AND "friend_correct" <= "friend_answers");
ALTER TABLE "quizzes"
  ADD CONSTRAINT "quizzes_question_count_check" CHECK ("question_count" BETWEEN 10 AND 30),
  ADD CONSTRAINT "quizzes_friends_answered_check" CHECK ("friends_answered" >= 0);
ALTER TABLE "quiz_questions"
  ADD CONSTRAINT "quiz_questions_author_choice_check" CHECK ("author_choice" IS NULL OR "author_choice" BETWEEN 0 AND 3);
