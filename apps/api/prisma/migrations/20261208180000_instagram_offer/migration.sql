-- CreateTable
CREATE TABLE "instagram_offers" (
    "user_id" UUID NOT NULL,
    "clicked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instagram_offers_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "instagram_offers" ADD CONSTRAINT "instagram_offers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
