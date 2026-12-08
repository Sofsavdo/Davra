-- CreateTable
CREATE TABLE "ad_network_stats" (
    "day" DATE NOT NULL,
    "placement" VARCHAR(24) NOT NULL,
    "grp" VARCHAR(12) NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ad_network_stats_pkey" PRIMARY KEY ("day","placement","grp")
);
