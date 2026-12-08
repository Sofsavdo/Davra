-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL,
    "code" VARCHAR(6) NOT NULL,
    "owner_id" UUID NOT NULL,
    "game" VARCHAR(32) NOT NULL,
    "params" JSONB NOT NULL,
    "spec" JSONB NOT NULL,
    "state" VARCHAR(10) NOT NULL DEFAULT 'lobby',
    "max_players" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "last_activity_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_members" (
    "id" UUID NOT NULL,
    "room_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(3),

    CONSTRAINT "room_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rooms_code_key" ON "rooms"("code");
CREATE INDEX "rooms_state_last_activity_at_idx" ON "rooms"("state", "last_activity_at");
CREATE UNIQUE INDEX "room_members_session_id_key" ON "room_members"("session_id");
CREATE UNIQUE INDEX "room_members_room_id_user_id_key" ON "room_members"("room_id", "user_id");

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Room life cycle and size limits.
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_state_check" CHECK ("state" IN ('lobby', 'running', 'finished', 'closed'));
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_max_players_check" CHECK ("max_players" BETWEEN 2 AND 200);
