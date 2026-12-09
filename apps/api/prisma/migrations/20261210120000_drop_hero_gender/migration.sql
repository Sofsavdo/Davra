-- The hero no longer has a gender choice: one character per XP rank (owner decision 2026-12-10).
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_hero_gender_check";
ALTER TABLE "users" DROP COLUMN IF EXISTS "hero_gender";
