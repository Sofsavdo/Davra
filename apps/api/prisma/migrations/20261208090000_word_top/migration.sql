-- CreateTable
CREATE TABLE "word_bank" (
    "id" UUID NOT NULL,
    "lang" VARCHAR(8) NOT NULL,
    "word" VARCHAR(32) NOT NULL,
    "length" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "word_bank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "word_pairs" (
    "id" UUID NOT NULL,
    "from_lang" VARCHAR(8) NOT NULL,
    "word" VARCHAR(48) NOT NULL,
    "to_lang" VARCHAR(8) NOT NULL,
    "translation" VARCHAR(48) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "word_pairs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "word_bank_lang_word_key" ON "word_bank"("lang", "word");

-- CreateIndex
CREATE INDEX "word_bank_lang_length_idx" ON "word_bank"("lang", "length");

-- CreateIndex
CREATE UNIQUE INDEX "word_pairs_from_lang_word_to_lang_key" ON "word_pairs"("from_lang", "word", "to_lang");

-- CreateIndex
CREATE INDEX "word_pairs_from_lang_to_lang_idx" ON "word_pairs"("from_lang", "to_lang");

-- The stored length always matches the word; a language never translates to itself.
ALTER TABLE "word_bank" ADD CONSTRAINT "word_bank_length_check" CHECK ("length" = char_length("word") AND "length" >= 2);
ALTER TABLE "word_pairs" ADD CONSTRAINT "word_pairs_langs_check" CHECK ("from_lang" <> "to_lang");
