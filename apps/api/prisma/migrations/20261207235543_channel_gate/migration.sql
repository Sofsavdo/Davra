-- CreateEnum
CREATE TYPE "SubscriptionState" AS ENUM ('verified', 'join_requested', 'skipped');

-- CreateTable
CREATE TABLE "channel_subscriptions" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel" VARCHAR(40) NOT NULL,
    "state" "SubscriptionState" NOT NULL,
    "passed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recheck_24h_at" TIMESTAMPTZ(3),
    "still_in_24h" BOOLEAN,
    "recheck_7d_at" TIMESTAMPTZ(3),
    "still_in_7d" BOOLEAN,
    "created_content_at" TIMESTAMPTZ(3),

    CONSTRAINT "channel_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "channel_subscriptions_campaign_id_state_idx" ON "channel_subscriptions"("campaign_id", "state");

-- CreateIndex
CREATE INDEX "channel_subscriptions_passed_at_idx" ON "channel_subscriptions"("passed_at");

-- CreateIndex
CREATE UNIQUE INDEX "channel_subscriptions_campaign_id_user_id_key" ON "channel_subscriptions"("campaign_id", "user_id");

-- AddForeignKey
ALTER TABLE "channel_subscriptions" ADD CONSTRAINT "channel_subscriptions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_subscriptions" ADD CONSTRAINT "channel_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
