-- CreateTable (range-partitioned by month, TZ 9.3)
CREATE TABLE "analytics_events" (
    "id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "user_id" UUID,
    "src" VARCHAR(32),
    "platform" VARCHAR(12) NOT NULL DEFAULT 'server',
    "props" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id", "created_at")
) PARTITION BY RANGE ("created_at");

CREATE INDEX "analytics_events_name_created_at_idx" ON "analytics_events"("name", "created_at");
CREATE INDEX "analytics_events_user_id_created_at_idx" ON "analytics_events"("user_id", "created_at");

CREATE TABLE "analytics_events_default" PARTITION OF "analytics_events" DEFAULT;
DO $$
DECLARE
  month_start date := date_trunc('month', now())::date;
  i int;
BEGIN
  FOR i IN 0..12 LOOP
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS %I PARTITION OF "analytics_events" FOR VALUES FROM (%L) TO (%L)',
      'analytics_events_' || to_char(month_start + (i || ' month')::interval, 'YYYYMM'),
      month_start + (i || ' month')::interval,
      month_start + ((i + 1) || ' month')::interval
    );
  END LOOP;
END $$;
