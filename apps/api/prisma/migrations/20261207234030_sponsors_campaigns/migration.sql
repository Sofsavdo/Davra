-- CreateEnum
CREATE TYPE "SponsorStatus" AS ENUM ('pending', 'approved', 'rejected', 'suspended');

-- CreateEnum
CREATE TYPE "CampaignFormat" AS ENUM ('channel_gate', 'broadcast', 'sponsor_unlock', 'ad_slot', 'branded_test', 'branded_skin', 'result_card', 'region_sponsorship', 'prize_campaign', 'web_network');

-- CreateEnum
CREATE TYPE "PriceUnit" AS ENUM ('per_1000', 'per_action', 'per_day', 'fixed');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('draft', 'submitted', 'returned', 'approved', 'active', 'paused', 'finished', 'rejected');

-- AlterTable
ALTER TABLE "admin_users" ADD COLUMN     "sponsor_id" UUID;

-- CreateTable
CREATE TABLE "sponsors" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "logo_url" VARCHAR(512),
    "website" VARCHAR(256),
    "telegram" VARCHAR(64),
    "instagram" VARCHAR(64),
    "contact_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(32) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "legal_name" VARCHAR(200),
    "tax_id" VARCHAR(32),
    "bank_details" VARCHAR(500),
    "category" VARCHAR(64),
    "contract_file" VARCHAR(512),
    "contract_until" TIMESTAMPTZ(3),
    "payment_terms" VARCHAR(500),
    "status" "SponsorStatus" NOT NULL DEFAULT 'pending',
    "review_note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sponsors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_items" (
    "id" UUID NOT NULL,
    "format" "CampaignFormat" NOT NULL,
    "unit" "PriceUnit" NOT NULL,
    "unit_price_uzs" INTEGER NOT NULL,
    "min_quantity" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "price_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "sponsor_id" UUID NOT NULL,
    "format" "CampaignFormat" NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'draft',
    "quantity" INTEGER NOT NULL,
    "unit" "PriceUnit" NOT NULL,
    "price_uzs" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "audience" JSONB NOT NULL DEFAULT '{}',
    "creative" JSONB NOT NULL DEFAULT '{}',
    "review_note" VARCHAR(500),
    "submitted_at" TIMESTAMPTZ(3),
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" UUID,
    "paid_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_events" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "actor_type" VARCHAR(16) NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(48) NOT NULL,
    "from_status" "CampaignStatus",
    "to_status" "CampaignStatus",
    "note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sponsors_status_idx" ON "sponsors"("status");

-- CreateIndex
CREATE UNIQUE INDEX "price_items_format_key" ON "price_items"("format");

-- CreateIndex
CREATE INDEX "campaigns_sponsor_id_status_idx" ON "campaigns"("sponsor_id", "status");

-- CreateIndex
CREATE INDEX "campaigns_status_starts_at_idx" ON "campaigns"("status", "starts_at");

-- CreateIndex
CREATE INDEX "campaign_events_campaign_id_created_at_idx" ON "campaign_events"("campaign_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_users_sponsor_id_idx" ON "admin_users"("sponsor_id");

-- AddForeignKey
ALTER TABLE "admin_users" ADD CONSTRAINT "admin_users_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_events" ADD CONSTRAINT "campaign_events_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only campaign history.
CREATE TRIGGER campaign_events_append_only
  BEFORE UPDATE OR DELETE ON "campaign_events"
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();

-- A campaign price must never be negative and a campaign must end after it starts.
ALTER TABLE "price_items" ADD CONSTRAINT "price_items_price_nonneg" CHECK ("unit_price_uzs" >= 0 AND "min_quantity" >= 1);
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_dates_ok" CHECK ("ends_at" > "starts_at");
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_amounts_ok" CHECK ("price_uzs" >= 0 AND "quantity" >= 1);
