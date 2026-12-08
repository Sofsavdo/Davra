-- AlterTable
ALTER TABLE "prizes" ADD COLUMN     "webhook_secret_enc" TEXT;

-- AlterTable
ALTER TABLE "vouchers" ADD COLUMN     "claim_by" TIMESTAMPTZ(3),
ADD COLUMN     "reminded_at" TIMESTAMPTZ(3);

-- The claim sweep looks for unclaimed vouchers whose window has closed (TZ 6.7).
CREATE INDEX "vouchers_status_claim_by_idx" ON "vouchers" ("status", "claim_by");
