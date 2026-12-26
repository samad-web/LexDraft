-- Sign-up and password-reset codes also go by email (owner 2026-12-26: if the
-- WhatsApp code fails, the code should come by mail too). The email gets its
-- own code, so the server knows which one was used: only the WhatsApp code
-- proves the number. Additive only.
alter table phone_otp_challenges add column if not exists email_code_hash text;
alter table phone_otp_challenges add column if not exists email_to text;
