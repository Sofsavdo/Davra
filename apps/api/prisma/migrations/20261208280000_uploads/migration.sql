-- Files outside the database: creative images and sponsor contracts (TZ 5.4, Q61).
CREATE TYPE "UploadKind" AS ENUM ('creative_image', 'contract');

CREATE TABLE "uploads" (
  "id" UUID NOT NULL,
  "kind" "UploadKind" NOT NULL,
  "sponsor_id" UUID,
  "filename" VARCHAR(200) NOT NULL,
  "mime" VARCHAR(64) NOT NULL,
  "size" INTEGER NOT NULL,
  "sha256" VARCHAR(64) NOT NULL,
  "storage_key" VARCHAR(128) NOT NULL,
  "created_by" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "uploads_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "uploads_size_check" CHECK ("size" > 0 AND "size" <= 10485760)
);

CREATE UNIQUE INDEX "uploads_storage_key_key" ON "uploads"("storage_key");
CREATE INDEX "uploads_sponsor_id_kind_idx" ON "uploads"("sponsor_id", "kind");
