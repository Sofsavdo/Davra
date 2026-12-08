-- CreateTable
CREATE TABLE "blitz_questions" (
    "id" UUID NOT NULL,
    "category" VARCHAR(24) NOT NULL,
    "level" VARCHAR(2),
    "lang" VARCHAR(8) NOT NULL,
    "text" VARCHAR(240) NOT NULL,
    "options" TEXT[],
    "correct" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blitz_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "blitz_questions_lang_category_text_key" ON "blitz_questions"("lang", "category", "text");

-- CreateIndex
CREATE INDEX "blitz_questions_category_lang_active_idx" ON "blitz_questions"("category", "lang", "active");

-- Four options, the key points at one of them (TZ 4.4).
ALTER TABLE "blitz_questions"
  ADD CONSTRAINT "blitz_questions_options_check" CHECK (cardinality("options") = 4),
  ADD CONSTRAINT "blitz_questions_correct_check" CHECK ("correct" BETWEEN 0 AND 3),
  ADD CONSTRAINT "blitz_questions_level_check" CHECK ("level" IS NULL OR "level" IN ('A1','A2','B1','B2','C1'));
