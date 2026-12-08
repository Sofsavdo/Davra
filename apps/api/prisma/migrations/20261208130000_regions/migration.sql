-- CreateTable
CREATE TABLE "region_points" (
    "id" UUID NOT NULL,
    "season" VARCHAR(7) NOT NULL,
    "region" VARCHAR(8) NOT NULL,
    "user_id" UUID NOT NULL,
    "points" INTEGER NOT NULL,
    "source_type" VARCHAR(32) NOT NULL,
    "source_id" VARCHAR(64) NOT NULL,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "region_points_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "region_points_points_check" CHECK ("points" > 0)
);

-- CreateTable
CREATE TABLE "region_season_results" (
    "id" UUID NOT NULL,
    "season" VARCHAR(7) NOT NULL,
    "region" VARCHAR(8) NOT NULL,
    "rank" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "players" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "region_season_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "region_points_idempotency_key_key" ON "region_points"("idempotency_key");

-- CreateIndex
CREATE INDEX "region_points_season_region_idx" ON "region_points"("season", "region");

-- CreateIndex
CREATE INDEX "region_points_user_id_created_at_idx" ON "region_points"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "region_season_results_season_region_key" ON "region_season_results"("season", "region");

-- AddForeignKey
ALTER TABLE "region_points" ADD CONSTRAINT "region_points_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only journal (CLAUDE.md): rows are never updated or deleted.
CREATE TRIGGER region_points_append_only
  BEFORE UPDATE OR DELETE ON "region_points"
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();
