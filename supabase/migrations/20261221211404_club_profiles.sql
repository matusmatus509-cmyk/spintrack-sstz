-- Optional public-facing club profile details. Club membership still gates visibility.
alter table public.clubs
  add column if not exists description text not null default '',
  add column if not exists photo_url text not null default '';

grant update(name, description, photo_url) on public.clubs to authenticated;
drop policy if exists club_owner_update on public.clubs;
create policy club_owner_update on public.clubs for update to authenticated
  using (club_private.my_role(id) = 'owner')
  with check (club_private.my_role(id) = 'owner');
