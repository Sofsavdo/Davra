-- CreateTable
CREATE TABLE "streaks" (
    "user_id" UUID NOT NULL,
    "current" INTEGER NOT NULL DEFAULT 0,
    "best" INTEGER NOT NULL DEFAULT 0,
    "last_day" DATE,
    "start_day" DATE,
    "freeze_week" VARCHAR(8),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "streaks_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "streaks_current_check" CHECK ("current" >= 0 AND "best" >= "current")
);

-- CreateTable
CREATE TABLE "streak_rewards" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "milestone" INTEGER NOT NULL,
    "run_start" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "streak_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_leagues" (
    "user_id" UUID NOT NULL,
    "tier" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_leagues_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "user_leagues_tier_check" CHECK ("tier" BETWEEN 1 AND 10)
);

-- CreateTable
CREATE TABLE "league_members" (
    "id" UUID NOT NULL,
    "week" DATE NOT NULL,
    "tier" INTEGER NOT NULL,
    "group_no" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "league_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "league_results" (
    "id" UUID NOT NULL,
    "week" DATE NOT NULL,
    "tier" INTEGER NOT NULL,
    "group_no" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "rank" INTEGER NOT NULL,
    "xp" INTEGER NOT NULL,
    "promoted" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "league_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "streak_rewards_user_id_milestone_run_start_key" ON "streak_rewards"("user_id", "milestone", "run_start");

-- CreateIndex
CREATE UNIQUE INDEX "league_members_week_user_id_key" ON "league_members"("week", "user_id");

-- CreateIndex
CREATE INDEX "league_members_week_tier_group_no_idx" ON "league_members"("week", "tier", "group_no");

-- CreateIndex
CREATE UNIQUE INDEX "league_results_week_user_id_key" ON "league_results"("week", "user_id");

-- CreateIndex
CREATE INDEX "league_results_week_tier_group_no_rank_idx" ON "league_results"("week", "tier", "group_no", "rank");

-- AddForeignKey
ALTER TABLE "streaks" ADD CONSTRAINT "streaks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "streak_rewards" ADD CONSTRAINT "streak_rewards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_leagues" ADD CONSTRAINT "user_leagues_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "league_members" ADD CONSTRAINT "league_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "league_results" ADD CONSTRAINT "league_results_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
