-- CreateTable
CREATE TABLE "ad_stats" (
    "campaign_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ad_stats_pkey" PRIMARY KEY ("campaign_id","day")
);

-- AddForeignKey
ALTER TABLE "ad_stats" ADD CONSTRAINT "ad_stats_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ad_stats" ADD CONSTRAINT "ad_stats_nonneg_check" CHECK ("impressions" >= 0 AND "clicks" >= 0);
