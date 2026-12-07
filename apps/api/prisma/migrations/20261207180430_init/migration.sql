-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'inactive', 'bot_unreachable', 'suspicious', 'restricted', 'blocked', 'deletion_requested', 'merged');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "display_name" VARCHAR(64) NOT NULL,
    "avatar_url" TEXT,
    "lang" VARCHAR(8) NOT NULL DEFAULT 'uz',
    "region_code" VARCHAR(8),
    "age_group" VARCHAR(8),
    "status" "UserStatus" NOT NULL DEFAULT 'active',
    "is_telegram_verified" BOOLEAN NOT NULL DEFAULT false,
    "merged_into_id" UUID,
    "last_active_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" VARCHAR(128) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "users_status_idx" ON "users"("status");
