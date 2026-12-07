-- Before this release the language of Telegram sign-ups was copied from Telegram's language_code, which
-- is often Russian on Uzbek phones, and nobody could change it. Uzbek is the default; people now
-- choose a language themselves (site switcher, bot /lang). Pre-launch data only.
UPDATE "users" SET "lang" = 'uz' WHERE "lang" <> 'uz';
