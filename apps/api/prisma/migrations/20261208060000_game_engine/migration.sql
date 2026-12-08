-- CreateEnum
CREATE TYPE "GameSessionStatus" AS ENUM ('started', 'completed', 'expired');

-- DropIndex
DROP INDEX "vouchers_status_claim_by_idx";

-- CreateTable
CREATE TABLE "game_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "game" VARCHAR(32) NOT NULL,
    "status" "GameSessionStatus" NOT NULL DEFAULT 'started',
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "completed_at" TIMESTAMPTZ(3),
    "score" INTEGER,
    "duration_ms" INTEGER,
    "suspicious" BOOLEAN NOT NULL DEFAULT false,
    "flags" TEXT[],
    "private_state" JSONB NOT NULL,
    "result" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "xp_transactions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" VARCHAR(32) NOT NULL,
    "source_type" VARCHAR(32) NOT NULL,
    "source_id" VARCHAR(64) NOT NULL,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "xp_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_levels" (
    "user_id" UUID NOT NULL,
    "xp_total" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_levels_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "game_sessions_user_id_game_started_at_idx" ON "game_sessions"("user_id", "game", "started_at");

-- CreateIndex
CREATE INDEX "game_sessions_game_status_expires_at_idx" ON "game_sessions"("game", "status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "xp_transactions_idempotency_key_key" ON "xp_transactions"("idempotency_key");

-- CreateIndex
CREATE INDEX "xp_transactions_user_id_created_at_idx" ON "xp_transactions"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_transactions" ADD CONSTRAINT "xp_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_levels" ADD CONSTRAINT "user_levels_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- XP is a signed journal that never changes (TZ 9.4); the materialized total can never go negative.
ALTER TABLE "xp_transactions" ADD CONSTRAINT "xp_transactions_amount_check" CHECK ("amount" <> 0);
ALTER TABLE "user_levels" ADD CONSTRAINT "user_levels_check" CHECK ("xp_total" >= 0 AND "level" >= 1);
CREATE TRIGGER xp_transactions_append_only
  BEFORE UPDATE OR DELETE ON "xp_transactions"
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();

-- A completed session carries its score and finish time.
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_completed_check"
  CHECK ("status" <> 'completed' OR ("completed_at" IS NOT NULL AND "score" IS NOT NULL));
