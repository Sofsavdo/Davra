-- CreateEnum
CREATE TYPE "RecPeriod" AS ENUM ('day', 'week');
CREATE TYPE "RecTier" AS ENUM ('starter', 'premium', 'vip');
CREATE TYPE "RecStatus" AS ENUM ('pending', 'awarded', 'dismissed', 'withdrawn');

-- CreateTable
CREATE TABLE "prize_recommendations" (
    "id" UUID NOT NULL,
    "period_type" "RecPeriod" NOT NULL,
    "period_key" VARCHAR(10) NOT NULL,
    "tier" "RecTier" NOT NULL,
    "user_id" UUID NOT NULL,
    "rank" INTEGER NOT NULL,
    "xp" INTEGER NOT NULL,
    "invites" INTEGER NOT NULL,
    "invites_active" INTEGER NOT NULL,
    "games" INTEGER NOT NULL,
    "channels_passed" INTEGER NOT NULL,
    "channels_required" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "status" "RecStatus" NOT NULL DEFAULT 'pending',
    "prize_id" UUID,
    "voucher_id" UUID,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prize_recommendations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "prize_recommendation_runs" (
    "period_type" "RecPeriod" NOT NULL,
    "period_key" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prize_recommendation_runs_pkey" PRIMARY KEY ("period_type", "period_key")
);

CREATE UNIQUE INDEX "prize_recommendations_period_type_period_key_user_id_key" ON "prize_recommendations"("period_type", "period_key", "user_id");
CREATE INDEX "prize_recommendations_status_period_type_period_key_idx" ON "prize_recommendations"("status", "period_type", "period_key");
CREATE INDEX "prize_recommendations_user_id_idx" ON "prize_recommendations"("user_id");

ALTER TABLE "prize_recommendations" ADD CONSTRAINT "prize_recommendations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A person can win through this list only once, ever (backed by the database, not only by code).
CREATE UNIQUE INDEX "prize_recommendations_one_win_per_user" ON "prize_recommendations"("user_id") WHERE "status" = 'awarded';
-- The decision columns are only meaningful for finished rows.
ALTER TABLE "prize_recommendations" ADD CONSTRAINT "prize_recommendations_awarded_has_prize" CHECK ("status" <> 'awarded' OR "prize_id" IS NOT NULL);
