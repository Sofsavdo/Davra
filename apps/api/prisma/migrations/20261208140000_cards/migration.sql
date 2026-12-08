-- CreateTable
CREATE TABLE "card_templates" (
    "id" UUID NOT NULL,
    "code" VARCHAR(48) NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "names" JSONB NOT NULL,
    "style" JSONB NOT NULL,
    "unlock" JSONB NOT NULL,
    "season_code" VARCHAR(64),
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "card_templates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "card_templates_kind_check" CHECK ("kind" IN ('greeting', 'result'))
);

-- CreateTable
CREATE TABLE "user_cards" (
    "id" UUID NOT NULL,
    "public_id" VARCHAR(10) NOT NULL,
    "user_id" UUID NOT NULL,
    "template_code" VARCHAR(48) NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "lang" VARCHAR(2) NOT NULL,
    "name" VARCHAR(64),
    "wish" VARCHAR(200),
    "game" VARCHAR(32),
    "score" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_cards_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "user_cards_kind_check" CHECK ("kind" IN ('greeting', 'result'))
);

-- CreateTable
CREATE TABLE "card_unlocks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "template_code" VARCHAR(48) NOT NULL,
    "via" VARCHAR(24) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "card_unlocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "card_templates_code_key" ON "card_templates"("code");

-- CreateIndex
CREATE INDEX "card_templates_kind_active_sort_idx" ON "card_templates"("kind", "active", "sort");

-- CreateIndex
CREATE UNIQUE INDEX "user_cards_public_id_key" ON "user_cards"("public_id");

-- CreateIndex
CREATE INDEX "user_cards_user_id_created_at_idx" ON "user_cards"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "card_unlocks_user_id_template_code_key" ON "card_unlocks"("user_id", "template_code");

-- AddForeignKey
ALTER TABLE "user_cards" ADD CONSTRAINT "user_cards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_unlocks" ADD CONSTRAINT "card_unlocks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
