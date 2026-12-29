-- Sign in with Apple (iPhone app, build 4+).
-- Additive only: one nullable column on users and a partial unique index.
--
-- users.apple_sub  Apple's stable user id ("sub" claim of the identity token,
--                  per app team). Set when an existing DifAi user signs in with
--                  Apple for the first time (matched on a Google-proved email,
--                  or linked right after a password sign-in in the app).
--                  Apple never creates a DifAi account: accounts are made and
--                  paid for on the website.
alter table users add column if not exists apple_sub text;

create unique index if not exists users_apple_sub_key on users (apple_sub) where apple_sub is not null;
