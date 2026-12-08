-- CreateEnum
CREATE TYPE "BroadcastStatus" AS ENUM ('draft', 'scheduled', 'sending', 'paused', 'finished', 'cancelled');

-- CreateEnum
CREATE TYPE "BroadcastDeliveryStatus" AS ENUM ('queued', 'sending', 'sent', 'blocked', 'failed', 'skipped');

-- CreateTable
CREATE TABLE "broadcasts" (
    "id" UUID NOT NULL,
    "campaign_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "content" JSONB NOT NULL,
    "image_url" TEXT,
    "segment" JSONB NOT NULL DEFAULT '{}',
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "status" "BroadcastStatus" NOT NULL DEFAULT 'draft',
    "scheduled_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "paid_overflow" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "broadcasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "broadcast_deliveries" (
    "id" UUID NOT NULL,
    "broadcast_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "BroadcastDeliveryStatus" NOT NULL DEFAULT 'queued',
    "reason" VARCHAR(32),
    "sent_at" TIMESTAMPTZ(3),
    "clicked_at" TIMESTAMPTZ(3),
    "opted_out_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "broadcast_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "broadcasts_status_scheduled_at_idx" ON "broadcasts"("status", "scheduled_at");

-- CreateIndex
CREATE INDEX "broadcast_deliveries_broadcast_id_status_idx" ON "broadcast_deliveries"("broadcast_id", "status");

-- CreateIndex
CREATE INDEX "broadcast_deliveries_user_id_sent_at_idx" ON "broadcast_deliveries"("user_id", "sent_at");

-- CreateIndex
CREATE UNIQUE INDEX "broadcast_deliveries_broadcast_id_user_id_key" ON "broadcast_deliveries"("broadcast_id", "user_id");

-- AddForeignKey
ALTER TABLE "broadcasts" ADD CONSTRAINT "broadcasts_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broadcast_deliveries" ADD CONSTRAINT "broadcast_deliveries_broadcast_id_fkey" FOREIGN KEY ("broadcast_id") REFERENCES "broadcasts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broadcast_deliveries" ADD CONSTRAINT "broadcast_deliveries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "broadcasts" ADD CONSTRAINT "broadcasts_paid_overflow_check" CHECK ("paid_overflow" >= 0);
-- Weekly cap lookups: "was this user sent an ad in the last 7 days".
CREATE INDEX "broadcast_deliveries_sent_idx" ON "broadcast_deliveries" ("user_id", "sent_at") WHERE "status" = 'sent';
