-- CreateTable
CREATE TABLE "prediction_events" (
    "id" UUID NOT NULL,
    "public_id" VARCHAR(10) NOT NULL,
    "titles" JSONB NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'open',
    "closes_at" TIMESTAMPTZ(3) NOT NULL,
    "xp_reward" INTEGER NOT NULL,
    "correct_option_id" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prediction_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prediction_options" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "labels" JSONB NOT NULL,

    CONSTRAINT "prediction_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prediction_picks" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "option_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prediction_picks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prediction_events_public_id_key" ON "prediction_events"("public_id");
CREATE INDEX "prediction_events_status_closes_at_idx" ON "prediction_events"("status", "closes_at");
CREATE UNIQUE INDEX "prediction_options_event_id_position_key" ON "prediction_options"("event_id", "position");
CREATE UNIQUE INDEX "prediction_picks_event_id_user_id_key" ON "prediction_picks"("event_id", "user_id");
CREATE INDEX "prediction_picks_option_id_idx" ON "prediction_picks"("option_id");

-- AddForeignKey
ALTER TABLE "prediction_options" ADD CONSTRAINT "prediction_options_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "prediction_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "prediction_picks" ADD CONSTRAINT "prediction_picks_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "prediction_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "prediction_picks" ADD CONSTRAINT "prediction_picks_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "prediction_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "prediction_picks" ADD CONSTRAINT "prediction_picks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Life cycle: a resolved event names its winning option; XP is bounded; no money anywhere.
ALTER TABLE "prediction_events" ADD CONSTRAINT "prediction_events_status_check" CHECK ("status" IN ('open', 'resolved', 'cancelled'));
ALTER TABLE "prediction_events" ADD CONSTRAINT "prediction_events_xp_check" CHECK ("xp_reward" BETWEEN 1 AND 1000);
ALTER TABLE "prediction_events" ADD CONSTRAINT "prediction_events_resolved_check"
  CHECK (("status" = 'resolved') = ("correct_option_id" IS NOT NULL AND "resolved_at" IS NOT NULL));
ALTER TABLE "prediction_options" ADD CONSTRAINT "prediction_options_position_check" CHECK ("position" BETWEEN 0 AND 5);
