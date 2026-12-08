-- CreateTable
CREATE TABLE "external_games" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "titles" JSONB NOT NULL,
    "url" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "public_key" TEXT NOT NULL,
    "max_score" INTEGER NOT NULL DEFAULT 1000000,
    "min_duration_ms" INTEGER NOT NULL DEFAULT 5000,
    "xp_reward" INTEGER NOT NULL DEFAULT 10,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "license_from" TIMESTAMPTZ(3),
    "license_until" TIMESTAMPTZ(3),
    "ad_rights" JSONB NOT NULL DEFAULT '{}',
    "license_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "external_games_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "external_games_code_key" ON "external_games"("code");

-- A game goes live only over HTTPS, with sane limits and a licence window that makes sense.
ALTER TABLE "external_games" ADD CONSTRAINT "external_games_code_check" CHECK ("code" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$');
ALTER TABLE "external_games" ADD CONSTRAINT "external_games_https_check" CHECK ("url" LIKE 'https://%' AND "origin" LIKE 'https://%');
ALTER TABLE "external_games" ADD CONSTRAINT "external_games_limits_check"
  CHECK ("max_score" BETWEEN 1 AND 100000000 AND "min_duration_ms" BETWEEN 0 AND 3600000 AND "xp_reward" BETWEEN 0 AND 1000);
ALTER TABLE "external_games" ADD CONSTRAINT "external_games_license_check"
  CHECK ("license_from" IS NULL OR "license_until" IS NULL OR "license_until" > "license_from");
