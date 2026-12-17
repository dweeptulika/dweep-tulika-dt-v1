-- Allow public pages to show a scheduled article once its publication time has arrived.
-- Existing editors-can-read-all policy remains unchanged. This is a policy-only
-- change; it does not modify article rows or expose future scheduled content.

drop policy if exists "public can read due scheduled articles" on public.articles;

create policy "public can read due scheduled articles"
on public.articles
for select
to anon, authenticated
using (
  status = 'scheduled'
  and published_at is not null
  and published_at <= now()
);
