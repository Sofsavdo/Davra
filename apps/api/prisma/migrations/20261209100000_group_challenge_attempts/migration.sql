-- A group challenge member may play more than once; the best score counts (TZ 4.5).
CREATE TABLE "group_challenge_attempts" (
    "id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "group_challenge_attempts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "group_challenge_attempts_session_id_key" ON "group_challenge_attempts"("session_id");
CREATE INDEX "group_challenge_attempts_member_id_idx" ON "group_challenge_attempts"("member_id");

ALTER TABLE "group_challenge_attempts"
    ADD CONSTRAINT "group_challenge_attempts_member_id_fkey"
    FOREIGN KEY ("member_id") REFERENCES "group_challenge_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_challenge_attempts"
    ADD CONSTRAINT "group_challenge_attempts_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Every play so far becomes the first attempt of its member.
INSERT INTO "group_challenge_attempts" ("id", "member_id", "session_id", "created_at")
SELECT gen_random_uuid(), "id", "session_id", "created_at"
FROM "group_challenge_members" WHERE "session_id" IS NOT NULL;
