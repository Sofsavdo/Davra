-- CreateEnum
CREATE TYPE "LetterUnlockRule" AS ENUM ('date', 'weekly', 'friends', 'birthday');

-- CreateEnum
CREATE TYPE "LetterStatus" AS ENUM ('visible', 'held', 'hidden', 'removed');

-- CreateEnum
CREATE TYPE "ReportTargetType" AS ENUM ('letter', 'quiz');

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('abuse', 'threat', 'sexual', 'self_harm', 'spam', 'other');

-- AlterEnum
ALTER TYPE "QuizStatus" ADD VALUE 'hidden';

-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "letters_telegram_only" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "letter_boxes" (
    "id" UUID NOT NULL,
    "public_id" VARCHAR(10) NOT NULL,
    "owner_id" UUID NOT NULL,
    "unlock_rule" "LetterUnlockRule" NOT NULL DEFAULT 'weekly',
    "unlock_at" TIMESTAMPTZ(3),
    "birthday_month" SMALLINT,
    "birthday_day" SMALLINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "letter_boxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "letters" (
    "id" UUID NOT NULL,
    "box_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "anonymous" BOOLEAN NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "status" "LetterStatus" NOT NULL DEFAULT 'visible',
    "opens_at" TIMESTAMPTZ(3),
    "risk" VARCHAR(8) NOT NULL DEFAULT 'low',
    "body_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "letters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "target_type" "ReportTargetType" NOT NULL,
    "target_id" VARCHAR(36) NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_blocks" (
    "id" UUID NOT NULL,
    "blocker_id" UUID NOT NULL,
    "blocked_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_restrictions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" VARCHAR(32) NOT NULL,
    "reason" VARCHAR(256) NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "lifted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_actions" (
    "id" UUID NOT NULL,
    "actor_admin_id" UUID,
    "target_type" VARCHAR(16) NOT NULL,
    "target_id" VARCHAR(36) NOT NULL,
    "action" VARCHAR(32) NOT NULL,
    "reason" VARCHAR(256),
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "word_filters" (
    "id" UUID NOT NULL,
    "term" VARCHAR(64) NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "word_filters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "letter_boxes_public_id_key" ON "letter_boxes"("public_id");

-- CreateIndex
CREATE UNIQUE INDEX "letter_boxes_owner_id_key" ON "letter_boxes"("owner_id");

-- CreateIndex
CREATE INDEX "letters_box_id_status_created_at_idx" ON "letters"("box_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "letters_author_id_created_at_idx" ON "letters"("author_id", "created_at");

-- CreateIndex
CREATE INDEX "letters_status_opens_at_idx" ON "letters"("status", "opens_at");

-- CreateIndex
CREATE INDEX "reports_target_type_target_id_idx" ON "reports"("target_type", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "reports_reporter_id_target_type_target_id_key" ON "reports"("reporter_id", "target_type", "target_id");

-- CreateIndex
CREATE INDEX "user_blocks_blocked_id_idx" ON "user_blocks"("blocked_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_blocks_blocker_id_blocked_id_key" ON "user_blocks"("blocker_id", "blocked_id");

-- CreateIndex
CREATE INDEX "user_restrictions_user_id_kind_idx" ON "user_restrictions"("user_id", "kind");

-- CreateIndex
CREATE INDEX "moderation_actions_target_type_target_id_idx" ON "moderation_actions"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "moderation_actions_created_at_idx" ON "moderation_actions"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "word_filters_term_kind_key" ON "word_filters"("term", "kind");

-- AddForeignKey
ALTER TABLE "letter_boxes" ADD CONSTRAINT "letter_boxes_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "letters" ADD CONSTRAINT "letters_box_id_fkey" FOREIGN KEY ("box_id") REFERENCES "letter_boxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "letters" ADD CONSTRAINT "letters_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_restrictions" ADD CONSTRAINT "user_restrictions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Moderation decisions are an append-only journal (CLAUDE.md rules, TZ 7.1).
CREATE TRIGGER moderation_actions_append_only
  BEFORE UPDATE OR DELETE ON "moderation_actions"
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();

-- Letters: at most 500 characters of text (TZ 4.2); the column is wider only to be safe with multi-byte input.
ALTER TABLE "letters" ADD CONSTRAINT "letters_body_len_chk" CHECK (char_length("body") BETWEEN 1 AND 500);
ALTER TABLE "letters" ADD CONSTRAINT "letters_risk_chk" CHECK ("risk" IN ('low', 'medium', 'high'));
ALTER TABLE "letter_boxes" ADD CONSTRAINT "letter_boxes_birthday_chk" CHECK (
  ("birthday_month" IS NULL AND "birthday_day" IS NULL)
  OR ("birthday_month" BETWEEN 1 AND 12 AND "birthday_day" BETWEEN 1 AND 31)
);
ALTER TABLE "word_filters" ADD CONSTRAINT "word_filters_kind_chk" CHECK ("kind" IN ('stem', 'word'));
