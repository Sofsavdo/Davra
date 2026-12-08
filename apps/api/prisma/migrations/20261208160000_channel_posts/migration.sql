-- CreateTable
CREATE TABLE "channel_posts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "quiz_id" UUID NOT NULL,
    "chat_id" BIGINT NOT NULL,
    "channel_name" VARCHAR(64) NOT NULL,
    "channel_title" VARCHAR(255),
    "message_id" INTEGER NOT NULL,
    "lang" VARCHAR(8) NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'active',
    "content_hash" VARCHAR(64) NOT NULL,
    "last_edited_at" TIMESTAMPTZ(3),
    "last_checked_at" TIMESTAMPTZ(3),
    "last_error" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_posts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "channel_posts_chat_id_quiz_id_key" ON "channel_posts"("chat_id", "quiz_id");
CREATE INDEX "channel_posts_status_last_checked_at_idx" ON "channel_posts"("status", "last_checked_at");
CREATE INDEX "channel_posts_user_id_status_idx" ON "channel_posts"("user_id", "status");

-- AddForeignKey
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A post is live, stopped by its author, or broken (bot removed, message deleted).
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_status_check" CHECK ("status" IN ('active', 'stopped', 'broken'));
