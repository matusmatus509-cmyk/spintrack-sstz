import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const alice = '11111111-1111-4111-8111-111111111111';
const bob = '22222222-2222-4222-8222-222222222222';
const eve = '33333333-3333-4333-8333-333333333333';

async function createDb({ withStorage = true } = {}) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;`);
  if (withStorage) {
    await db.exec(`
      create schema storage;
      create table storage.buckets (id text primary key, name text not null, public boolean not null default false);
      create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
      alter table storage.objects enable row level security;
      grant select, insert, update, delete on storage.objects to authenticated;
      create function storage.foldername(name text) returns text[] language sql immutable as $$
        select case when array_length(string_to_array(name, '/'), 1) > 1
          then (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
          else array[]::text[] end
      $$;
      grant usage on schema storage to anon, authenticated;
    `);
  }
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const file of (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await fs.readFile(new URL(file, dir), 'utf8'));
  }
  for (const [id, name] of [[alice, 'Alice'], [bob, 'Bob'], [eve, 'Eve']]) {
    await db.query('insert into auth.users values ($1, $2)', [id, { display_name: name, handle: name.toLowerCase() }]);
  }
  // Alice and Bob are accepted friends; Eve is a stranger.
  await db.query(
    `insert into public.friend_requests (requester_id, recipient_id, status) values ($1, $2, 'accepted')`,
    [alice, bob],
  );
  const as = async (id, role = id ? 'authenticated' : 'anon') => {
    await db.exec(`reset role; set role ${role};`);
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id || '']);
  };
  return { db, as };
}

const metrics = (overrides = {}) => ({
  elo: 1310,
  elo_games: 42,
  wins_month: 5,
  played_month: 9,
  wins_30d: 8,
  played_30d: 14,
  wins_season: 30,
  played_season: 61,
  trainings_month: 4,
  trainings_30d: 10,
  minutes_month: 240,
  minutes_30d: 600,
  ...overrides,
});

test('leaderboard RPC returns only aggregate whitelist and honors private/friends/community scope', async () => {
  const { db, as } = await createDb();
  await as(alice);
  await db.query('select public.upsert_leaderboard_metrics($1, $2)', [
    JSON.stringify({ ...metrics(), privateNote: 'SECRET', photos: ['secret-url'] }),
    'private',
  ]);
  await as(bob);
  await db.query('select public.upsert_leaderboard_metrics($1, $2)', [JSON.stringify(metrics({ elo: 1500 })), 'friends']);
  await as(eve);
  await db.query('select public.upsert_leaderboard_metrics($1, $2)', [JSON.stringify(metrics({ elo: 1600 })), 'community']);

  // Stranger sees only Eve (community), never Alice (private) or Bob (friends-only).
  const eveView = (await db.query('select * from public.get_player_leaderboard()')).rows;
  assert.deepEqual(eveView.map((r) => r.owner_id), [eve]);
  assert.equal(eveView[0].elo, 1600);
  assert.ok(!('privateNote' in eveView[0]) && !('photos' in eveView[0]));

  // Bob sees himself and community Eve, not private Alice.
  await as(bob);
  const bobView = (await db.query('select * from public.get_player_leaderboard()')).rows;
  assert.deepEqual(new Set(bobView.map((r) => r.owner_id)), new Set([bob, eve]));

  // Alice flips to friends visibility -> Bob now sees her, Eve still does not.
  await as(alice);
  await db.query('select public.upsert_leaderboard_metrics($1, $2)', [JSON.stringify(metrics()), 'friends']);
  await as(bob);
  const bobAfter = (await db.query('select * from public.get_player_leaderboard()')).rows;
  assert.deepEqual(new Set(bobAfter.map((r) => r.owner_id)), new Set([alice, bob, eve]));
  await as(eve);
  const eveAfter = (await db.query('select * from public.get_player_leaderboard()')).rows;
  assert.deepEqual(eveAfter.map((r) => r.owner_id), [eve]);

  // Anonymous visitor gets community entries only.
  await as(alice);
  await db.query('select public.upsert_leaderboard_metrics($1, $2)', [JSON.stringify(metrics()), 'community']);
  await as(null, 'anon');
  const anonView = (await db.query('select * from public.get_player_leaderboard()')).rows;
  assert.deepEqual(new Set(anonView.map((r) => r.owner_id)), new Set([alice, eve]));
  // Anonymous cannot call the write RPC at all (permission denied).
  await assert.rejects(
    () => db.query('select public.upsert_leaderboard_metrics($1, $2)', [JSON.stringify(metrics()), 'community']),
  );
  await db.close();
});

test('direct table tampering is denied by grants and RPC ignores spoofed owner_id', async () => {
  const { db, as } = await createDb();
  await as(alice);
  await assert.rejects(
    () => db.query('insert into public.player_leaderboard (owner_id, visibility) values ($1, $2)', [bob, 'community']),
  );
  await assert.rejects(
    () => db.query('update public.player_leaderboard set visibility = $1', ['community']),
  );
  await assert.rejects(
    () => db.query('delete from public.player_leaderboard'),
  );
  // Passing owner_id inside the metrics jsonb cannot override auth.uid().
  await db.query('select public.upsert_leaderboard_metrics($1, $2)', [
    JSON.stringify(metrics({ owner_id: bob })),
    'community',
  ]);
  const all = (await db.query('select owner_id::text as id from public.player_leaderboard')).rows;
  assert.deepEqual(all, [{ id: alice }]);
  await db.close();
});

test('private player-photos bucket enforces owner-folder RLS for select, upload, update, delete and signed URLs', async () => {
  const { db, as } = await createDb({ withStorage: true });
  const buckets = (await db.query(`select id, public from storage.buckets where id = 'player-photos'`)).rows;
  assert.equal(buckets.length, 1);
  assert.equal(buckets[0].public, false, 'bucket is private (requires signed URLs)');

  // Seed Bob's private photo as superuser before switching to RLS-restricted users.
  await db.exec('reset role;');
  await db.query(`insert into storage.objects (bucket_id, name) values ('player-photos', $1)`, [
    `${bob}/photo2.jpg`,
  ]);

  await as(alice);
  // Alice uploads into her own folder.
  await db.query(`insert into storage.objects (bucket_id, name) values ('player-photos', $1)`, [
    `${alice}/photo1.jpg`,
  ]);
  // Alice cannot upload into Bob's folder, nor use another bucket under her uid name.
  await assert.rejects(() =>
    db.query(`insert into storage.objects (bucket_id, name) values ('player-photos', $1)`, [`${bob}/intruder.jpg`]),
  );
  await assert.rejects(() =>
    db.query(`insert into storage.objects (bucket_id, name) values ('other-bucket', $1)`, [`${alice}/f.jpg`]),
  );

  // Alice sees only her own photo in player-photos.
  const aliceRows = (await db.query(`select name from storage.objects where bucket_id = 'player-photos'`)).rows.map((r) => r.name);
  assert.deepEqual(aliceRows, [`${alice}/photo1.jpg`]);
  assert.equal((await db.query(`select count(*)::int as c from storage.objects where name like '${bob}%'`, [])).rows[0].c, 0);

  // Alice cannot update or delete Bob's file (policies filter rows out).
  await db.query(`update storage.objects set name = $1 where bucket_id = 'player-photos' and name = $2`, [
    `${bob}/hacked.jpg`,
    `${bob}/photo2.jpg`,
  ]);
  await db.query(`delete from storage.objects where bucket_id = 'player-photos' and name = $1`, [
    `${bob}/photo2.jpg`,
  ]);
  // Direct select as Bob confirms Bob's file is untouched.
  await as(bob);
  const bobNames = (await db.query(`select name from storage.objects where bucket_id = 'player-photos'`)).rows.map((r) => r.name);
  assert.deepEqual(bobNames, [`${bob}/photo2.jpg`]);
  // Bob also cannot read Alice's photo.
  assert.ok(!bobNames.includes(`${alice}/photo1.jpg`));
  await db.query(`delete from storage.objects where bucket_id = 'player-photos' and name = $1`, [`${bob}/photo2.jpg`]);
  await db.exec('reset role;');
  const remaining = (await db.query(`select name from storage.objects`)).rows.map((r) => r.name);
  assert.deepEqual(remaining, [`${alice}/photo1.jpg`]);
  await db.close();
});

test('player_hub migration also succeeds cleanly when Supabase storage schema is absent (plain Postgres)', async () => {
  const { db } = await createDb({ withStorage: false });
  assert.equal((await db.query(`select count(*)::int as c from public.player_leaderboard`)).rows[0].c, 0);
  await db.close();
});
