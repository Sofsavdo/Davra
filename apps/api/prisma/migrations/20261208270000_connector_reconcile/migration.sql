ALTER TABLE "connector_batches" ADD COLUMN "reconcile_state" VARCHAR(12),
ADD COLUMN "reconciled_at" TIMESTAMPTZ(3),
ADD COLUMN "partner_issued" INTEGER,
ADD COLUMN "partner_redeemed" INTEGER,
ADD COLUMN "partner_converted" INTEGER,
ADD COLUMN "voucher_batch_id" UUID;
