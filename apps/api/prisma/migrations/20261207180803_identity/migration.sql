-- CreateEnum
CREATE TYPE "ConsentKind" AS ENUM ('terms', 'privacy', 'ads');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "signup_ref_user_id" UUID,
ADD COLUMN     "signup_src" VARCHAR(32);

-- CreateTable
CREATE TABLE "guest_identities" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "recovery_code_hash" VARCHAR(64) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "guest_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telegram_identities" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "telegram_id" BIGINT NOT NULL,
    "username" VARCHAR(64),
    "first_name" VARCHAR(128),
    "last_name" VARCHAR(128),
    "language_code" VARCHAR(16),
    "is_premium" BOOLEAN NOT NULL DEFAULT false,
    "photo_url" TEXT,
    "bot_started_at" TIMESTAMPTZ(3),
    "bot_blocked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "telegram_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_settings" (
    "user_id" UUID NOT NULL,
    "notify_flags" JSONB NOT NULL DEFAULT '{}',
    "ads_opt_out" BOOLEAN NOT NULL DEFAULT false,
    "letters_signed_only" BOOLEAN NOT NULL DEFAULT false,
    "letters_anonymous_off" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_settings_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "user_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "ConsentKind" NOT NULL,
    "version" VARCHAR(16) NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "refresh_token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_devices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "client_device_id" VARCHAR(64) NOT NULL,
    "user_agent" VARCHAR(512),
    "ip_hash" VARCHAR(64),
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_status_history" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "from_status" "UserStatus",
    "to_status" "UserStatus" NOT NULL,
    "reason" VARCHAR(256) NOT NULL,
    "actor_admin_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_merges" (
    "id" UUID NOT NULL,
    "from_user_id" UUID NOT NULL,
    "to_user_id" UUID NOT NULL,
    "summary" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_merges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telegram_link_tokens" (
    "id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "user_id" UUID NOT NULL,
    "telegram_id" BIGINT,
    "telegram_data" JSONB,
    "confirmed_at" TIMESTAMPTZ(3),
    "consumed_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telegram_link_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guest_identities_user_id_key" ON "guest_identities"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "guest_identities_token_hash_key" ON "guest_identities"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "guest_identities_recovery_code_hash_key" ON "guest_identities"("recovery_code_hash");

-- CreateIndex
CREATE UNIQUE INDEX "telegram_identities_user_id_key" ON "telegram_identities"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "telegram_identities_telegram_id_key" ON "telegram_identities"("telegram_id");

-- CreateIndex
CREATE INDEX "user_consents_user_id_kind_created_at_idx" ON "user_consents"("user_id", "kind", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_refresh_token_hash_key" ON "user_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_idx" ON "user_sessions"("user_id");

-- CreateIndex
CREATE INDEX "user_sessions_family_id_idx" ON "user_sessions"("family_id");

-- CreateIndex
CREATE INDEX "user_devices_client_device_id_idx" ON "user_devices"("client_device_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_devices_user_id_client_device_id_key" ON "user_devices"("user_id", "client_device_id");

-- CreateIndex
CREATE INDEX "user_status_history_user_id_created_at_idx" ON "user_status_history"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "user_merges_from_user_id_idx" ON "user_merges"("from_user_id");

-- CreateIndex
CREATE INDEX "user_merges_to_user_id_idx" ON "user_merges"("to_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "telegram_link_tokens_token_hash_key" ON "telegram_link_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "telegram_link_tokens_user_id_idx" ON "telegram_link_tokens"("user_id");

-- AddForeignKey
ALTER TABLE "guest_identities" ADD CONSTRAINT "guest_identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telegram_identities" ADD CONSTRAINT "telegram_identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "user_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_devices" ADD CONSTRAINT "user_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_status_history" ADD CONSTRAINT "user_status_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Append-only journals (CLAUDE.md rules): forbid UPDATE and DELETE at the database level.
-- TRUNCATE (used only by tests and maintenance) does not fire row triggers.
CREATE OR REPLACE FUNCTION forbid_journal_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only (% is not allowed)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER user_status_history_append_only
  BEFORE UPDATE OR DELETE ON "user_status_history"
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();

CREATE TRIGGER user_merges_append_only
  BEFORE UPDATE OR DELETE ON "user_merges"
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();

CREATE TRIGGER user_consents_append_only
  BEFORE UPDATE OR DELETE ON "user_consents"
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();
