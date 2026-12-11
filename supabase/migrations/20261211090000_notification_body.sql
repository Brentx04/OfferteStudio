-- The client's own words with a notification (for example the remark when a progress statement is rejected),
-- so the inbox can show them even when there is no matching row in messages.
alter table public.notifications add column if not exists body text;
