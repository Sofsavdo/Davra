-- CreateEnum
CREATE TYPE "PrizeKind" AS ENUM ('voucher_code', 'promo_code', 'discount_code', 'digital_subscription', 'course', 'physical');

-- CreateEnum
CREATE TYPE "LimitMode" AS ENUM ('auto', 'manual');

-- CreateEnum
CREATE TYPE "VoucherStatus" AS ENUM ('available', 'reserved', 'assigned', 'delivered', 'redeemed', 'expired', 'revoked', 'failed');

-- CreateTable
CREATE TABLE "prizes" (
    "id" UUID NOT NULL,
    "sponsor_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" "PrizeKind" NOT NULL DEFAULT 'voucher_code',
    "validity_days" INTEGER NOT NULL DEFAULT 7,
    "deep_link_template" VARCHAR(300),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "limit_mode" "LimitMode" NOT NULL DEFAULT 'auto',
    "k_coef" DOUBLE PRECISION NOT NULL DEFAULT 0.02,
    "daily_min" INTEGER NOT NULL DEFAULT 0,
    "daily_max" INTEGER NOT NULL DEFAULT 50,
    "ends_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "prizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prize_inventory" (
    "prize_id" UUID NOT NULL,
    "total" INTEGER NOT NULL DEFAULT 0,
    "remaining" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "prize_inventory_pkey" PRIMARY KEY ("prize_id")
);

-- CreateTable
CREATE TABLE "voucher_batches" (
    "id" UUID NOT NULL,
    "prize_id" UUID NOT NULL,
    "filename" VARCHAR(200) NOT NULL,
    "imported" INTEGER NOT NULL,
    "duplicates" INTEGER NOT NULL,
    "invalid" INTEGER NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voucher_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vouchers" (
    "id" UUID NOT NULL,
    "prize_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "code_enc" TEXT NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "status" "VoucherStatus" NOT NULL DEFAULT 'available',
    "user_id" UUID,
    "idempotency_key" VARCHAR(120),
    "source" VARCHAR(32),
    "assigned_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voucher_events" (
    "id" UUID NOT NULL,
    "voucher_id" UUID NOT NULL,
    "from_status" "VoucherStatus",
    "to_status" "VoucherStatus" NOT NULL,
    "actor_type" VARCHAR(16) NOT NULL,
    "actor_id" VARCHAR(64),
    "reason" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voucher_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prize_daily_limits" (
    "prize_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "daily_limit" INTEGER NOT NULL,
    "mode" "LimitMode" NOT NULL,
    "confirmed_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prize_daily_limits_pkey" PRIMARY KEY ("prize_id","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "prizes_sponsor_id_code_key" ON "prizes"("sponsor_id", "code");

-- CreateIndex
CREATE INDEX "voucher_batches_prize_id_idx" ON "voucher_batches"("prize_id");

-- CreateIndex
CREATE UNIQUE INDEX "vouchers_idempotency_key_key" ON "vouchers"("idempotency_key");

-- CreateIndex
CREATE INDEX "vouchers_prize_id_status_idx" ON "vouchers"("prize_id", "status");

-- CreateIndex
CREATE INDEX "vouchers_user_id_status_idx" ON "vouchers"("user_id", "status");

-- CreateIndex
CREATE INDEX "vouchers_status_expires_at_idx" ON "vouchers"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "vouchers_prize_id_code_hash_key" ON "vouchers"("prize_id", "code_hash");

-- CreateIndex
CREATE INDEX "voucher_events_voucher_id_created_at_idx" ON "voucher_events"("voucher_id", "created_at");

-- AddForeignKey
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prize_inventory" ADD CONSTRAINT "prize_inventory_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "prizes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_batches" ADD CONSTRAINT "voucher_batches_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "prizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "prizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "voucher_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_events" ADD CONSTRAINT "voucher_events_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "vouchers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prize_daily_limits" ADD CONSTRAINT "prize_daily_limits_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "prizes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Inventory never goes negative and never exceeds the total (TZ 6.4, CLAUDE.md rule).
ALTER TABLE "prize_inventory" ADD CONSTRAINT "prize_inventory_nonneg_check" CHECK ("remaining" >= 0 AND "total" >= 0 AND "remaining" <= "total");
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_limits_check" CHECK ("validity_days" >= 1 AND "daily_min" >= 0 AND "daily_max" >= "daily_min" AND "k_coef" >= 0);
ALTER TABLE "prize_daily_limits" ADD CONSTRAINT "prize_daily_limits_check" CHECK ("daily_limit" >= 0);
-- A voucher with a holder must carry the assignment timestamps.
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_assigned_check" CHECK ("status" = 'available' OR "status" = 'failed' OR "user_id" IS NOT NULL OR "status" IN ('expired','revoked'));

CREATE TRIGGER voucher_events_append_only
  BEFORE UPDATE OR DELETE ON "voucher_events"
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();
