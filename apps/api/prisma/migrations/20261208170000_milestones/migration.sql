-- CreateTable
CREATE TABLE "milestone_awards" (
    "id" UUID NOT NULL,
    "public_id" VARCHAR(10) NOT NULL,
    "milestone" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "player_number" INTEGER NOT NULL,
    "awarded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milestone_awards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "milestone_awards_public_id_key" ON "milestone_awards"("public_id");
CREATE UNIQUE INDEX "milestone_awards_milestone_key" ON "milestone_awards"("milestone");
CREATE INDEX "milestone_awards_user_id_idx" ON "milestone_awards"("user_id");

-- AddForeignKey
ALTER TABLE "milestone_awards" ADD CONSTRAINT "milestone_awards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One award per milestone; the number is positive.
ALTER TABLE "milestone_awards" ADD CONSTRAINT "milestone_awards_number_check" CHECK ("milestone" > 0 AND "player_number" > 0);
