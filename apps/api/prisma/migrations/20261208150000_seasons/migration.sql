-- AlterTable
ALTER TABLE "seasons" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "skin" JSONB,
ADD COLUMN "hero_game" VARCHAR(32),
ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "user_cards" ADD COLUMN "stats" JSONB;

-- Recap cards join greetings and results.
ALTER TABLE "card_templates" DROP CONSTRAINT "card_templates_kind_check";
ALTER TABLE "card_templates" ADD CONSTRAINT "card_templates_kind_check" CHECK ("kind" IN ('greeting', 'result', 'recap'));
ALTER TABLE "user_cards" DROP CONSTRAINT "user_cards_kind_check";
ALTER TABLE "user_cards" ADD CONSTRAINT "user_cards_kind_check" CHECK ("kind" IN ('greeting', 'result', 'recap'));
