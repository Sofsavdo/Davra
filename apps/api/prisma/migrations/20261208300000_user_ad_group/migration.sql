-- Ad network impact (Q13): which test group a player was in when they signed up.
ALTER TABLE "users" ADD COLUMN "ad_group" VARCHAR(8);
ALTER TABLE "users" ADD CONSTRAINT "users_ad_group_check" CHECK ("ad_group" IS NULL OR "ad_group" IN ('network', 'control'));
CREATE INDEX "users_ad_group_idx" ON "users"("ad_group") WHERE "ad_group" IS NOT NULL;
