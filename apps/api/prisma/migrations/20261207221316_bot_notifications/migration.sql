-- CreateEnum
CREATE TYPE "BotChatStatus" AS ENUM ('member', 'administrator', 'left', 'kicked');

-- CreateEnum
CREATE TYPE "NotificationPriority" AS ENUM ('security', 'prize', 'service', 'ads');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('pending', 'sent', 'batched', 'skipped', 'failed');

-- AlterTable
ALTER TABLE "telegram_identities" ADD COLUMN     "write_access_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "bot_chats" (
    "id" UUID NOT NULL,
    "chat_id" BIGINT NOT NULL,
    "type" VARCHAR(16) NOT NULL,
    "title" VARCHAR(256),
    "status" "BotChatStatus" NOT NULL,
    "added_by" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_chats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" VARCHAR(32) NOT NULL,
    "priority" "NotificationPriority" NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'pending',
    "reason" VARCHAR(64),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bot_chats_chat_id_key" ON "bot_chats"("chat_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_kind_created_at_idx" ON "notifications"("user_id", "kind", "created_at");

-- CreateIndex
CREATE INDEX "notifications_status_created_at_idx" ON "notifications"("status", "created_at");

-- CreateIndex
CREATE INDEX "telegram_identities_bot_blocked_at_idx" ON "telegram_identities"("bot_blocked_at");
