-- CreateTable
CREATE TABLE "daily_challenges" (
    "id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "lang" VARCHAR(2) NOT NULL,
    "items" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_plays" (
    "id" UUID NOT NULL,
    "challenge_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "game" VARCHAR(32) NOT NULL,
    "session_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_plays_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_challenges_day_lang_key" ON "daily_challenges"("day", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "daily_plays_session_id_key" ON "daily_plays"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_plays_challenge_id_user_id_game_key" ON "daily_plays"("challenge_id", "user_id", "game");

-- CreateIndex
CREATE INDEX "daily_plays_user_id_created_at_idx" ON "daily_plays"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "daily_plays" ADD CONSTRAINT "daily_plays_challenge_id_fkey" FOREIGN KEY ("challenge_id") REFERENCES "daily_challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_plays" ADD CONSTRAINT "daily_plays_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_plays" ADD CONSTRAINT "daily_plays_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
