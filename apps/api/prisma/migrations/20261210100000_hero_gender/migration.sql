-- Profile hero: male or female, outfit follows the XP rank (owner decision 2026-12-10).
ALTER TABLE "users" ADD COLUMN "hero_gender" VARCHAR(8);
ALTER TABLE "users" ADD CONSTRAINT "users_hero_gender_check" CHECK ("hero_gender" IS NULL OR "hero_gender" IN ('male', 'female'));
