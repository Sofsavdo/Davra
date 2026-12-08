-- CreateTable
CREATE TABLE "group_challenges" (
    "id" UUID NOT NULL,
    "public_id" VARCHAR(10) NOT NULL,
    "chat_id" BIGINT NOT NULL,
    "chat_title" VARCHAR(256),
    "creator_id" UUID NOT NULL,
    "game" VARCHAR(32) NOT NULL,
    "params" JSONB NOT NULL,
    "spec" JSONB NOT NULL,
    "lang" VARCHAR(8) NOT NULL,
    "message_id" INTEGER,
    "status" VARCHAR(12) NOT NULL DEFAULT 'active',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "content_hash" VARCHAR(64) NOT NULL DEFAULT '',
    "last_edited_at" TIMESTAMPTZ(3),
    "last_checked_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_challenge_members" (
    "id" UUID NOT NULL,
    "challenge_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_challenge_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "group_challenges_public_id_key" ON "group_challenges"("public_id");
CREATE INDEX "group_challenges_status_ends_at_idx" ON "group_challenges"("status", "ends_at");
CREATE INDEX "group_challenges_chat_id_created_at_idx" ON "group_challenges"("chat_id", "created_at");
CREATE UNIQUE INDEX "group_challenge_members_session_id_key" ON "group_challenge_members"("session_id");
CREATE UNIQUE INDEX "group_challenge_members_challenge_id_user_id_key" ON "group_challenge_members"("challenge_id", "user_id");

-- AddForeignKey
ALTER TABLE "group_challenges" ADD CONSTRAINT "group_challenges_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "group_challenge_members" ADD CONSTRAINT "group_challenge_members_challenge_id_fkey" FOREIGN KEY ("challenge_id") REFERENCES "group_challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_challenge_members" ADD CONSTRAINT "group_challenge_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "group_challenge_members" ADD CONSTRAINT "group_challenge_members_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Statuses, a sane period, and at most one running challenge per chat.
ALTER TABLE "group_challenges" ADD CONSTRAINT "group_challenges_status_check" CHECK ("status" IN ('active', 'finished', 'cancelled'));
ALTER TABLE "group_challenges" ADD CONSTRAINT "group_challenges_period_check" CHECK ("ends_at" > "starts_at");
CREATE UNIQUE INDEX "group_challenges_one_active_per_chat" ON "group_challenges"("chat_id") WHERE "status" = 'active';
