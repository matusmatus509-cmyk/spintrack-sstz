-- Club hub: polls (attendance and general), group chat and tournament posts by any member.
-- Run after 20261024103351_club_connections.sql. Every table has RLS; all writes go through
-- security-definer implementations in club_private that re-check the caller's club role.

-- ---------------------------------------------------------------- polls
create table public.club_polls (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  activity_id uuid references public.club_activities(id) on delete cascade,
  question text not null check (char_length(trim(question)) between 1 and 200),
  multiple boolean not null default false,
  closes_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index club_polls_club_idx on public.club_polls(club_id, created_at desc);
create index club_polls_activity_idx on public.club_polls(activity_id);
create index club_polls_author_idx on public.club_polls(author_id);

create table public.club_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.club_polls(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 120),
  sort_order integer not null default 0
);
create index club_poll_options_poll_idx on public.club_poll_options(poll_id, sort_order);

create table public.club_poll_votes (
  poll_id uuid not null references public.club_polls(id) on delete cascade,
  option_id uuid not null references public.club_poll_options(id) on delete cascade,
  voter_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, option_id, voter_id)
);
create index club_poll_votes_voter_idx on public.club_poll_votes(voter_id);
create index club_poll_votes_option_idx on public.club_poll_votes(option_id);

-- ---------------------------------------------------------------- chat
create table public.club_messages (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index club_messages_club_idx on public.club_messages(club_id, created_at desc);
create index club_messages_author_idx on public.club_messages(author_id);

-- ---------------------------------------------------------------- RLS
alter table public.club_polls enable row level security;
alter table public.club_poll_options enable row level security;
alter table public.club_poll_votes enable row level security;
alter table public.club_messages enable row level security;

revoke all on public.club_polls, public.club_poll_options, public.club_poll_votes, public.club_messages from anon, authenticated;
grant select on public.club_polls, public.club_poll_options, public.club_poll_votes, public.club_messages to authenticated;

create policy club_polls_read on public.club_polls for select to authenticated
  using(club_private.my_role(club_id) is not null);
create policy club_poll_options_read on public.club_poll_options for select to authenticated
  using(exists(select 1 from public.club_polls p where p.id = poll_id));
create policy club_poll_votes_read on public.club_poll_votes for select to authenticated
  using(exists(select 1 from public.club_polls p where p.id = poll_id));
create policy club_messages_read on public.club_messages for select to authenticated
  using(club_private.my_role(club_id) is not null);

-- ---------------------------------------------------------------- polls: write paths
create function club_private.create_club_poll(p_club uuid, p_question text, p_options text[],
  p_multiple boolean, p_closes_at timestamptz, p_activity uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Najprv sa prihlás.'; end if;
  perform 1 from public.clubs where id = p_club for update;
  if club_private.my_role(p_club) is null then raise exception 'Najprv sa pridaj do klubu.'; end if;
  if char_length(trim(coalesce(p_question, ''))) not between 1 and 200 then raise exception 'Otázka musí mať 1 až 200 znakov.'; end if;
  if coalesce(cardinality(p_options), 0) not between 2 and 12 then raise exception 'Anketa potrebuje 2 až 12 možností.'; end if;
  if exists(select 1 from unnest(p_options) l where l is null or char_length(trim(l)) not between 1 and 120) then
    raise exception 'Možnosť musí mať 1 až 120 znakov.';
  end if;
  if p_closes_at is not null and p_closes_at <= now() then raise exception 'Uzávierka musí byť v budúcnosti.'; end if;
  if p_activity is not null and not exists(select 1 from public.club_activities where id = p_activity and club_id = p_club) then
    raise exception 'Aktivita nie je v tomto klube.';
  end if;

  insert into public.club_polls(club_id, author_id, activity_id, question, multiple, closes_at)
    values(p_club, auth.uid(), p_activity, trim(p_question), coalesce(p_multiple, false), p_closes_at)
    returning id into v_id;
  insert into public.club_poll_options(poll_id, label, sort_order)
    select v_id, trim(o.label), o.ord::integer from unnest(p_options) with ordinality as o(label, ord);
  return v_id;
end; $$;
revoke all on function club_private.create_club_poll(uuid, text, text[], boolean, timestamptz, uuid) from public, anon;
grant execute on function club_private.create_club_poll(uuid, text, text[], boolean, timestamptz, uuid) to authenticated;
create function public.create_club_poll(p_club uuid, p_question text, p_options text[],
  p_multiple boolean, p_closes_at timestamptz, p_activity uuid) returns uuid
language sql security invoker set search_path='' as $$
  select club_private.create_club_poll(p_club, p_question, p_options, p_multiple, p_closes_at, p_activity);
$$;
revoke all on function public.create_club_poll(uuid, text, text[], boolean, timestamptz, uuid) from public, anon;
grant execute on function public.create_club_poll(uuid, text, text[], boolean, timestamptz, uuid) to authenticated;

-- Replaces the caller's previous choice in the poll. An empty array retracts the vote.
create function club_private.vote_club_poll(p_poll uuid, p_options uuid[]) returns void
language plpgsql security definer set search_path='' as $$
declare p public.club_polls;
begin
  if auth.uid() is null then raise exception 'Najprv sa prihlás.'; end if;
  select * into p from public.club_polls where id = p_poll for update;
  if not found or club_private.my_role(p.club_id) is null then raise exception 'Anketa nie je dostupná.'; end if;
  if p.closed_at is not null or (p.closes_at is not null and p.closes_at <= now()) then
    raise exception 'Anketa je už uzavretá.';
  end if;
  if exists(select 1 from unnest(coalesce(p_options, '{}'::uuid[])) o group by o having count(*) > 1) then
    raise exception 'Každú možnosť môžeš zvoliť iba raz.';
  end if;
  if coalesce(cardinality(p_options), 0) > 1 and not p.multiple then raise exception 'Vyber iba jednu možnosť.'; end if;
  if exists(select 1 from unnest(coalesce(p_options, '{}'::uuid[])) o
    where not exists(select 1 from public.club_poll_options x where x.id = o and x.poll_id = p_poll)) then
    raise exception 'Neplatná možnosť.';
  end if;

  delete from public.club_poll_votes where poll_id = p_poll and voter_id = auth.uid();
  insert into public.club_poll_votes(poll_id, option_id, voter_id)
    select p_poll, o, auth.uid() from unnest(coalesce(p_options, '{}'::uuid[])) o;
end; $$;
revoke all on function club_private.vote_club_poll(uuid, uuid[]) from public, anon;
grant execute on function club_private.vote_club_poll(uuid, uuid[]) to authenticated;
create function public.vote_club_poll(p_poll uuid, p_options uuid[]) returns void
language sql security invoker set search_path='' as $$
  select club_private.vote_club_poll(p_poll, p_options);
$$;
revoke all on function public.vote_club_poll(uuid, uuid[]) from public, anon;
grant execute on function public.vote_club_poll(uuid, uuid[]) to authenticated;

-- Author, coach or owner may close or delete a poll.
create function club_private.manage_club_poll(p_poll uuid, p_action text) returns void
language plpgsql security definer set search_path='' as $$
declare p public.club_polls; role text;
begin
  if auth.uid() is null then raise exception 'Najprv sa prihlás.'; end if;
  select * into p from public.club_polls where id = p_poll for update;
  if not found then raise exception 'Anketa nie je dostupná.'; end if;
  role := club_private.my_role(p.club_id);
  if role is null then raise exception 'Anketa nie je dostupná.'; end if;
  if p.author_id <> auth.uid() and role not in ('owner', 'coach') then
    raise exception 'Anketu môže spravovať autor, tréner alebo zakladateľ.';
  end if;
  if p_action = 'close' then
    update public.club_polls set closed_at = now() where id = p_poll and closed_at is null;
  elsif p_action = 'delete' then
    delete from public.club_polls where id = p_poll;
  else
    raise exception 'Neplatná akcia.';
  end if;
end; $$;
revoke all on function club_private.manage_club_poll(uuid, text) from public, anon;
grant execute on function club_private.manage_club_poll(uuid, text) to authenticated;
create function public.manage_club_poll(p_poll uuid, p_action text) returns void
language sql security invoker set search_path='' as $$
  select club_private.manage_club_poll(p_poll, p_action);
$$;
revoke all on function public.manage_club_poll(uuid, text) from public, anon;
grant execute on function public.manage_club_poll(uuid, text) to authenticated;

-- ---------------------------------------------------------------- chat: write paths
create function club_private.post_club_message(p_club uuid, p_body text) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Najprv sa prihlás.'; end if;
  perform 1 from public.clubs where id = p_club for update;
  if club_private.my_role(p_club) is null then raise exception 'Najprv sa pridaj do klubu.'; end if;
  if char_length(trim(coalesce(p_body, ''))) not between 1 and 2000 then raise exception 'Správa musí mať 1 až 2000 znakov.'; end if;
  insert into public.club_messages(club_id, author_id, body) values(p_club, auth.uid(), trim(p_body)) returning id into v_id;
  return v_id;
end; $$;
revoke all on function club_private.post_club_message(uuid, text) from public, anon;
grant execute on function club_private.post_club_message(uuid, text) to authenticated;
create function public.post_club_message(p_club uuid, p_body text) returns uuid
language sql security invoker set search_path='' as $$
  select club_private.post_club_message(p_club, p_body);
$$;
revoke all on function public.post_club_message(uuid, text) from public, anon;
grant execute on function public.post_club_message(uuid, text) to authenticated;

create function club_private.delete_club_message(p_message uuid) returns void
language plpgsql security definer set search_path='' as $$
declare m public.club_messages;
begin
  if auth.uid() is null then raise exception 'Najprv sa prihlás.'; end if;
  select * into m from public.club_messages where id = p_message;
  if not found or club_private.my_role(m.club_id) is null then raise exception 'Správa nie je dostupná.'; end if;
  if m.author_id <> auth.uid() and club_private.my_role(m.club_id) <> 'owner' then
    raise exception 'Cudziu správu môže odstrániť iba zakladateľ.';
  end if;
  delete from public.club_messages where id = p_message;
end; $$;
revoke all on function club_private.delete_club_message(uuid) from public, anon;
grant execute on function club_private.delete_club_message(uuid) to authenticated;
create function public.delete_club_message(p_message uuid) returns void
language sql security invoker set search_path='' as $$
  select club_private.delete_club_message(p_message);
$$;
revoke all on function public.delete_club_message(uuid) from public, anon;
grant execute on function public.delete_club_message(uuid) to authenticated;

-- ---------------------------------------------------------------- tournaments: any member may post a tournament
-- Trainings stay coach-only. Tournament posts are shared by any member so players can
-- forward an event they plan to enter. Everything else in the function is unchanged.
create or replace function club_private.publish_club_activity(p_club uuid, p_local_id text, p_payload jsonb, p_scheduled boolean, p_tags uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare activity uuid; shared jsonb; event_date date;
begin
 if auth.uid() is null then raise exception 'Najprv sa prihlás.'; end if;

 perform 1 from public.clubs where id=p_club for update;
 if club_private.my_role(p_club) is null then raise exception 'Najprv sa pridaj do klubu.'; end if;
 if p_scheduled and club_private.my_role(p_club) not in ('owner','coach') and coalesce(p_payload->>'category','') <> 'turnaj' then
   raise exception 'Rozpis môže vytvárať iba tréner.'; end if;
 if coalesce(cardinality(p_tags),0)>100 or exists(select 1 from unnest(p_tags) x where x is null or not exists(select 1 from public.club_members where club_id=p_club and user_id=x)) then raise exception 'Označiť môžeš iba členov klubu (najviac 100).'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 16000 then raise exception 'Príliš veľký záznam.'; end if;
  if exists(select 1 from jsonb_each(p_payload) fields where key = any(array[
    'category','date','startTime','location','title','publicNote','opponentName','matchScore',
    'matchResult','leagueName','teamHome','teamAway','round','eventCategory','placing','eventResult'
  ]) and value <> 'null'::jsonb and (jsonb_typeof(value) <> 'string'
    or char_length(value #>> '{}') > case when key = 'publicNote' then 4000 else 200 end))
    then raise exception 'Neplatný text aktivity.'; end if;
  if p_payload ? 'durationMinutes' and p_payload->'durationMinutes' <> 'null'::jsonb
    and jsonb_typeof(p_payload->'durationMinutes') <> 'number' then raise exception 'Neplatné trvanie.'; end if;
  if p_payload ? 'focusDrills' and p_payload->'focusDrills' <> 'null'::jsonb then
    if jsonb_typeof(p_payload->'focusDrills') <> 'array' or jsonb_array_length(p_payload->'focusDrills') > 50
      then raise exception 'Neplatná náplň tréningu.'; end if;
    if exists(select 1 from jsonb_array_elements(p_payload->'focusDrills') drill
      where jsonb_typeof(drill) <> 'string' or char_length(drill #>> '{}') > 80)
      then raise exception 'Neplatná náplň tréningu.'; end if;
  end if;
  if coalesce(p_payload->>'category', '') not in ('tréning', 'priatelsky', 'turnaj', 'liga', 'podujatie') then raise exception 'Neplatný typ aktivity.'; end if;
  if coalesce(p_payload->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Neplatný dátum.'; end if;
  event_date := (p_payload->>'date')::date;
  if p_payload->>'startTime' is not null and p_payload->>'startTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Neplatný čas.'; end if;
  if coalesce((p_payload->>'durationMinutes')::numeric, 0) not between 0 and 1440 then raise exception 'Neplatné trvanie.'; end if;
  select jsonb_strip_nulls(jsonb_object_agg(key, value)) into shared
  from jsonb_each(p_payload) where key = any(array[
    'category', 'date', 'startTime', 'durationMinutes', 'focusDrills', 'location', 'title',
    'publicNote', 'opponentName', 'matchScore', 'matchResult', 'leagueName', 'teamHome', 'teamAway',
    'round', 'eventCategory', 'placing', 'eventResult'
  ]);

 insert into public.club_activities(club_id,owner_id,local_id,activity_date,payload,scheduled,tagged_ids)
 values(p_club,auth.uid(),p_local_id,event_date,shared,p_scheduled,coalesce(p_tags,'{}'))
 on conflict(club_id,owner_id,local_id) do update set activity_date=excluded.activity_date,payload=excluded.payload,scheduled=excluded.scheduled,tagged_ids=excluded.tagged_ids returning id into activity;
 return activity;
end; $$;
