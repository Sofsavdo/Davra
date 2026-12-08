-- CreateTable
CREATE TABLE "duels" (
    "id" UUID NOT NULL,
    "public_id" VARCHAR(10) NOT NULL,
    "game" VARCHAR(32) NOT NULL,
    "params" JSONB NOT NULL,
    "spec" JSONB NOT NULL,
    "creator_id" UUID NOT NULL,
    "invitee_id" UUID,
    "rematch_of_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "duels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duel_plays" (
    "id" UUID NOT NULL,
    "duel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "duel_plays_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "duels_public_id_key" ON "duels"("public_id");

-- CreateIndex
CREATE INDEX "duels_creator_id_created_at_idx" ON "duels"("creator_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "duel_plays_session_id_key" ON "duel_plays"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "duel_plays_duel_id_user_id_key" ON "duel_plays"("duel_id", "user_id");

-- AddForeignKey
ALTER TABLE "duels" ADD CONSTRAINT "duels_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duel_plays" ADD CONSTRAINT "duel_plays_duel_id_fkey" FOREIGN KEY ("duel_id") REFERENCES "duels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duel_plays" ADD CONSTRAINT "duel_plays_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duel_plays" ADD CONSTRAINT "duel_plays_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
