-- Sponsor and platform tasks: join a Telegram channel or follow an Instagram page for XP (TZ 3, 5.1, 6.5).
-- The mandatory channel gate is now one required platform Telegram task (owner decision 2026-12-09).

-- CreateEnum
CREATE TYPE "TaskKind" AS ENUM ('telegram_channel', 'instagram');

-- CreateEnum
CREATE TYPE "TaskState" AS ENUM ('opened', 'verified', 'done', 'join_requested', 'skipped', 'revoked');

-- CreateTable
CREATE TABLE "sponsor_tasks" (
    "id" UUID NOT NULL,
    "kind" "TaskKind" NOT NULL,
    "sponsor_id" UUID,
    "campaign_id" UUID,
    "channel" VARCHAR(64),
    "url" VARCHAR(300) NOT NULL,
    "titles" JSONB NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "max_completions" INTEGER,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sponsor_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_completions" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "state" "TaskState" NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "opened_at" TIMESTAMPTZ(3),
    "passed_at" TIMESTAMPTZ(3),
    "recheck_24h_at" TIMESTAMPTZ(3),
    "still_in_24h" BOOLEAN,
    "recheck_7d_at" TIMESTAMPTZ(3),
    "still_in_7d" BOOLEAN,
    "revoked_at" TIMESTAMPTZ(3),
    "created_content_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "task_completions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sponsor_tasks_active_sort_idx" ON "sponsor_tasks"("active", "sort");

-- CreateIndex
CREATE INDEX "sponsor_tasks_campaign_id_idx" ON "sponsor_tasks"("campaign_id");

-- CreateIndex
CREATE INDEX "task_completions_task_id_state_idx" ON "task_completions"("task_id", "state");

-- CreateIndex
CREATE INDEX "task_completions_state_passed_at_idx" ON "task_completions"("state", "passed_at");

-- CreateIndex
CREATE INDEX "task_completions_user_id_idx" ON "task_completions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "task_completions_task_id_user_id_key" ON "task_completions"("task_id", "user_id");

-- AddForeignKey
ALTER TABLE "sponsor_tasks" ADD CONSTRAINT "sponsor_tasks_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sponsor_tasks" ADD CONSTRAINT "sponsor_tasks_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_completions" ADD CONSTRAINT "task_completions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "sponsor_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_completions" ADD CONSTRAINT "task_completions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Rules the database itself keeps.
ALTER TABLE "sponsor_tasks" ADD CONSTRAINT "sponsor_tasks_xp_range" CHECK ("xp" BETWEEN 0 AND 1000);
ALTER TABLE "sponsor_tasks" ADD CONSTRAINT "sponsor_tasks_max_completions_positive"
  CHECK ("max_completions" IS NULL OR "max_completions" > 0);
ALTER TABLE "sponsor_tasks" ADD CONSTRAINT "sponsor_tasks_telegram_has_channel"
  CHECK ("kind" <> 'telegram_channel' OR "channel" IS NOT NULL);
-- Only the platform's own Telegram channel may be mandatory.
ALTER TABLE "sponsor_tasks" ADD CONSTRAINT "sponsor_tasks_required_platform_telegram"
  CHECK (NOT "required" OR ("kind" = 'telegram_channel' AND "sponsor_id" IS NULL));
ALTER TABLE "task_completions" ADD CONSTRAINT "task_completions_xp_non_negative" CHECK ("xp" >= 0);

-- The old Web Instagram offer becomes a platform Instagram task (inactive when the link was empty).
INSERT INTO "sponsor_tasks" ("id", "kind", "url", "titles", "xp", "active", "sort", "updated_at")
SELECT gen_random_uuid(), 'instagram', s."value" #>> '{}',
       '{"uz":"Davra Instagram sahifasini kuzating","ru":"Подпишитесь на Instagram Davra","en":"Follow Davra on Instagram"}'::jsonb,
       10, true, 100, now()
FROM "system_settings" s
WHERE s."key" = 'instagram.follow_url'
  AND (s."value" #>> '{}') ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._/-]+/?$';
