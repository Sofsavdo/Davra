-- A sponsor campaign may offer its own Instagram account instead of the platform's (TZ 5.1, Q94).
ALTER TABLE "instagram_offers" ADD COLUMN "campaign_id" UUID;
CREATE INDEX "instagram_offers_campaign_id_idx" ON "instagram_offers"("campaign_id");
