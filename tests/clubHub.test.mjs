import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const owner = "11111111-1111-4111-8111-111111111111",
  coach = "22222222-2222-4222-8222-222222222222",
  player = "33333333-3333-4333-8333-333333333333",
  outsider = "44444444-4444-4444-8444-444444444444";

const trainingPayload = {
  category: "tréning",
  date: "2027-03-10",
  startTime: "18:00",
  durationMinutes: 90,
  location: "Hala",
  title: "Utorkový tréning",
  focusDrills: ["FH"],
};

async function setup() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated;
    grant execute on function auth.uid() to anon,authenticated;`);
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await fs.readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
    await db.exec(await fs.readFile(new URL(file, dir), "utf8"));
  for (const [id, handle] of [
    [owner, "owner"],
    [coach, "coach"],
    [player, "player"],
    [outsider, "outsider"],
  ])
    await db.query("insert into auth.users values($1,$2)", [id, { display_name: handle, handle }]);
  const as = async (id) => {
    await db.exec("reset role; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  };
  const rpc = async (name, args = []) =>
    (
      await db.query(
        `select public.${name}(${args.map((_, i) => "$" + (i + 1)).join(",")}) as value`,
        args,
      )
    ).rows[0].value;
  const count = async (table) => (await db.query(`select * from public.${table}`)).rows.length;
  return { db, as, rpc, count };
}

async function seedClub() {
  const env = await setup();
  const { db, as, rpc } = env;
  await as(owner);
  const club = await rpc("create_club", ["Klub"]);
  const code = (await db.query("select code from club_invite_codes")).rows[0].code;
  for (const who of [coach, player]) {
    await as(who);
    await rpc("join_club", [code]);
  }
  await as(owner);
  await rpc("manage_club_member", [club, coach, "coach"]);
  return { ...env, club };
}

test("tournament posts by any member, trainings coach-only", async () => {
  const { as, rpc, club } = await seedClub();
  await as(player);
  await assert.rejects(
    rpc("publish_club_activity", [club, "p-train", trainingPayload, true, []]),
    /iba tréner/,
  );
  const tournament = await rpc("publish_club_activity", [
    club,
    "p-tournament",
    { category: "turnaj", date: "2027-04-02", title: "Otvorené majstrovstvá", publicNote: "https://example.test/prihlaska", eventCategory: "Dorast" },
    true,
    [],
  ]);
  assert.match(tournament, /^[0-9a-f-]{36}$/);
});

test("polls: members vote, single-choice is enforced, results are club-only, closing stops voting", async () => {
  const { db, as, rpc, count, club } = await seedClub();
  await as(coach);
  const poll = await rpc("create_club_poll", [
    club,
    "Kto ide na utorok?",
    ["Prídem", "Neprídem", "Neviem"],
    false,
    null,
    null,
  ]);
  const options = (
    await db.query("select id,label from club_poll_options where poll_id=$1 order by sort_order", [poll])
  ).rows;
  assert.deepEqual(options.map((o) => o.label), ["Prídem", "Neprídem", "Neviem"]);

  await as(player);
  await assert.rejects(rpc("vote_club_poll", [poll, [options[0].id, options[1].id]]), /iba jednu/);
  await rpc("vote_club_poll", [poll, [options[0].id]]);
  await rpc("vote_club_poll", [poll, [options[1].id]]); // changing the answer replaces it
  assert.equal(await count("club_poll_votes"), 1);
  await as(outsider);
  assert.equal(await count("club_polls"), 0);
  assert.equal(await count("club_poll_votes"), 0);
  assert.equal(await count("club_poll_options"), 0);
  await assert.rejects(rpc("vote_club_poll", [poll, [options[0].id]]), /nie je dostupná/);
  await assert.rejects(rpc("create_club_poll", [club, "Vetrelec", ["A", "B"], false, null, null]), /pridaj/);

  await as(player);
  await assert.rejects(rpc("manage_club_poll", [poll, "close"]), /autor, tréner/);
  await as(coach);
  await rpc("manage_club_poll", [poll, "close"]);
  await as(player);
  await assert.rejects(rpc("vote_club_poll", [poll, [options[2].id]]), /uzavretá/);
});

test("multi-choice polls accept several options, reject foreign options and duplicates", async () => {
  const { db, as, rpc, club } = await seedClub();
  await as(player);
  const poll = await rpc("create_club_poll", [club, "Termíny", ["Pondelok", "Streda", "Piatok"], true, null, null]);
  const ids = (await db.query("select id from club_poll_options where poll_id=$1 order by sort_order", [poll])).rows.map((r) => r.id);
  await rpc("vote_club_poll", [poll, [ids[0], ids[2]]]);
  assert.equal((await db.query("select * from club_poll_votes where voter_id=$1", [player])).rows.length, 2);
  await assert.rejects(rpc("vote_club_poll", [poll, [ids[0], ids[0]]]), /iba raz/);
  await assert.rejects(rpc("vote_club_poll", [poll, ["55555555-5555-4555-8555-555555555555"]]), /Neplatná možnosť|nie je dostupná|invalid input/);
  await rpc("vote_club_poll", [poll, []]); // retract
  assert.equal((await db.query("select * from club_poll_votes")).rows.length, 0);
});

test("attendance poll links to a club training and cannot point at another club", async () => {
  const { db, as, rpc, club } = await seedClub();
  await as(coach);
  const training = await rpc("publish_club_activity", [club, "train-1", trainingPayload, true, []]);
  const poll = await rpc("create_club_poll", [club, "Kto ide?", ["Prídem", "Neprídem", "Neviem"], false, null, training]);
  assert.equal(
    (await db.query("select activity_id from club_polls where id=$1", [poll])).rows[0].activity_id,
    training,
  );
  await as(owner);
  const other = await rpc("create_club", ["Iný klub"]);
  await assert.rejects(
    rpc("create_club_poll", [other, "Zlý odkaz", ["A", "B"], false, null, training]),
    /nie je v tomto klube/,
  );
  await as(coach);
  await assert.rejects(rpc("create_club_poll", [club, "Minulosť", ["A", "B"], false, "2000-01-01T00:00:00Z", null]), /budúcnosti/);
  await assert.rejects(rpc("create_club_poll", [club, "Jedna", ["A"], false, null, null]), /2 až 12/);
});

test("chat: members post and read, outsiders see nothing, authors and owner may delete", async () => {
  const { db, as, rpc, count, club } = await seedClub();
  await as(player);
  const message = await rpc("post_club_message", [club, "  Ahoj tím  "]);
  assert.equal((await db.query("select body from club_messages where id=$1", [message])).rows[0].body, "Ahoj tím");
  await as(coach);
  await rpc("post_club_message", [club, "Pripravte pálky"]);
  await as(outsider);
  assert.equal(await count("club_messages"), 0);
  await assert.rejects(rpc("post_club_message", [club, "Vniknutie"]), /pridaj/);
  await assert.rejects(db.query("insert into club_messages(club_id,author_id,body) values($1,$2,'x')", [club, outsider]), /permission denied|row-level/);
  await as(coach);
  await assert.rejects(rpc("post_club_message", [club, "   "]), /1 až 2000/);
  await assert.rejects(rpc("delete_club_message", [message]), /zakladateľ/);
  await as(player);
  await rpc("delete_club_message", [message]);
  assert.equal(await count("club_messages"), 1);
  await as(owner);
  const coachMessage = (await db.query("select id from club_messages")).rows[0].id;
  await rpc("delete_club_message", [coachMessage]);
  assert.equal(await count("club_messages"), 0);
});

test("removed members lose access to polls and chat", async () => {
  const { db, as, rpc, count, club } = await seedClub();
  await as(coach);
  await rpc("create_club_poll", [club, "Súťaž", ["A", "B"], false, null, null]);
  await rpc("post_club_message", [club, "Správa"]);
  await as(owner);
  await rpc("manage_club_member", [club, coach, "remove"]);
  await as(coach);
  assert.equal(await count("club_polls"), 0);
  assert.equal(await count("club_messages"), 0);
  await assert.rejects(rpc("post_club_message", [club, "Stále tu"]), /pridaj/);
  assert.equal((await db.query("select 1 from club_members where club_id=$1 and user_id=$2", [club, coach])).rows.length, 0);
});

test("owner can switch coaches on and off; players cannot change roles", async () => {
  const { db, as, rpc, club } = await seedClub();
  await as(owner);
  await rpc("manage_club_member", [club, player, "coach"]);
  await rpc("manage_club_member", [club, coach, "player"]);
  const roles = Object.fromEntries(
    (await db.query("select user_id,role from club_members where club_id=$1", [club])).rows.map((r) => [r.user_id, r.role]),
  );
  assert.deepEqual(roles, { [owner]: "owner", [coach]: "player", [player]: "coach" });
  await as(player);
  await assert.rejects(rpc("manage_club_member", [club, coach, "coach"]), /zakladateľ/);
});
