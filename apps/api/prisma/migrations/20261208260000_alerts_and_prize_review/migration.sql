-- CreateEnum
CREATE TYPE "PrizeReviewStatus" AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE "AlertSeverity" AS ENUM ('info', 'warn', 'bad');
CREATE TYPE "AlertStatus" AS ENUM ('open', 'acked', 'resolved');

-- AlterTable
ALTER TABLE "prizes" ADD COLUMN "review_required" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "prize_reviews" (
    "id" UUID NOT NULL,
    "prize_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "source" VARCHAR(32) NOT NULL,
    "reason" VARCHAR(24) NOT NULL,
    "status" "PrizeReviewStatus" NOT NULL DEFAULT 'pending',
    "note" VARCHAR(300),
    "voucher_id" UUID,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prize_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "prize_reviews_idempotency_key_key" ON "prize_reviews"("idempotency_key");
CREATE INDEX "prize_reviews_status_created_at_idx" ON "prize_reviews"("status", "created_at");

ALTER TABLE "prize_reviews" ADD CONSTRAINT "prize_reviews_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "prizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "prize_reviews" ADD CONSTRAINT "prize_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "admin_alerts" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "severity" "AlertSeverity" NOT NULL DEFAULT 'warn',
    "count" INTEGER NOT NULL DEFAULT 1,
    "params" JSONB NOT NULL DEFAULT '{}',
    "section" VARCHAR(24) NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'open',
    "acked_by" UUID,
    "acked_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_alerts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "admin_alerts_status_created_at_idx" ON "admin_alerts"("status", "created_at");

-- At most one live (open or acknowledged) alert per condition: a repeat updates it.
CREATE UNIQUE INDEX "admin_alerts_one_live_per_key" ON "admin_alerts"("key") WHERE "status" <> 'resolved';
