-- CreateEnum
CREATE TYPE "ConnectorBatchStatus" AS ENUM ('requested', 'imported', 'failed');

-- AlterTable
ALTER TABLE "prizes" ADD COLUMN "connector" VARCHAR(16),
ADD COLUMN "connector_tier" VARCHAR(16),
ADD COLUMN "connector_min_stock" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "connector_batch_size" INTEGER NOT NULL DEFAULT 20;

-- CreateTable
CREATE TABLE "connector_batches" (
    "id" UUID NOT NULL,
    "prize_id" UUID NOT NULL,
    "requested" INTEGER NOT NULL,
    "status" "ConnectorBatchStatus" NOT NULL DEFAULT 'requested',
    "imported" INTEGER NOT NULL DEFAULT 0,
    "error" VARCHAR(200),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "connector_batches_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "connector_batches_prize_id_created_at_idx" ON "connector_batches"("prize_id", "created_at");

ALTER TABLE "connector_batches" ADD CONSTRAINT "connector_batches_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "prizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
