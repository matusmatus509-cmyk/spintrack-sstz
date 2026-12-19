import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLUB_POLL_SELECT,
  attendancePollFor,
  isUpcoming,
  myVote,
  parsePollOptions,
  pollResults,
  pollStatus,
  tournamentClubPayload,
} from "../src/utils/clubHub.ts";

const poll = {
  id: "p1",
  club_id: "c",
  author_id: "a",
  activity_id: null,
  question: "Kto ide?",
  multiple: true,
  closes_at: null,
  closed_at: null,
  created_at: "2027-01-01T10:00:00Z",
  options: [
    { id: "o2", poll_id: "p1", label: "Neprídem", sort_order: 1 },
    { id: "o1", poll_id: "p1", label: "Prídem", sort_order: 0 },
  ],
  votes: [
    { poll_id: "p1", option_id: "o1", voter_id: "u1" },
    { poll_id: "p1", option_id: "o1", voter_id: "u2" },
    { poll_id: "p1", option_id: "o2", voter_id: "u2" },
  ],
};

test("results keep option order and count each voter once for the share", () => {
  const { results, voters } = pollResults(poll);
  assert.equal(voters, 2);
  assert.deepEqual(results.map((r) => r.label), ["Prídem", "Neprídem"]);
  assert.equal(results[0].count, 2);
  assert.equal(results[0].share, 1);
  assert.equal(results[1].share, 0.5);
});

test("status reports closed polls and deadlines", () => {
  assert.equal(pollStatus(poll).label, "Otvorená");
  assert.equal(pollStatus({ ...poll, closed_at: "2027-01-02T00:00:00Z" }).closed, true);
  assert.equal(pollStatus({ ...poll, closes_at: "2026-12-01T00:00:00Z" }, Date.parse("2026-12-02T00:00:00Z")).closed, true);
});

test("my votes and attendance poll lookup", () => {
  assert.deepEqual(myVote(poll, "u2").sort(), ["o1", "o2"]);
  assert.deepEqual(myVote(poll, undefined), []);
  const older = { ...poll, id: "old", activity_id: "t1", created_at: "2026-12-01T00:00:00Z" };
  const newer = { ...poll, id: "new", activity_id: "t1", created_at: "2026-12-05T00:00:00Z" };
  assert.equal(attendancePollFor([older, newer], "t1").id, "new");
  assert.equal(attendancePollFor([older], "missing"), undefined);
});

test("club poll select pins the options relationship so PostgREST cannot pick the votes join table", () => {
  // club_poll_votes links club_polls and club_poll_options, so PostgREST also reports a
  // many-to-many path. Without the foreign-key hint the embed is ambiguous (PGRST201)
  // and the whole club view fails to load, hiding the invite code.
  assert.match(CLUB_POLL_SELECT, /options:club_poll_options!poll_id\(/);
  assert.doesNotMatch(CLUB_POLL_SELECT, /options:club_poll_options\(/);
  assert.match(CLUB_POLL_SELECT, /votes:club_poll_votes\(/);
});

test("poll options are trimmed, de-duplicated case-insensitively and blank lines dropped", () => {
  assert.deepEqual(
    parsePollOptions("  Pondelok \n\n pondelok\r\nStreda   večer\n"),
    ["Pondelok", "Streda večer"],
  );
});

test("upcoming rows respect duration and missing start time", () => {
  const now = Date.parse("2027-03-10T19:00:00");
  assert.equal(isUpcoming({ activity_date: "2027-03-10", payload: { startTime: "18:00", durationMinutes: 90, category: "tréning", date: "2027-03-10", focusDrills: [] } }, now), true);
  assert.equal(isUpcoming({ activity_date: "2027-03-10", payload: { startTime: "17:00", durationMinutes: 60, category: "tréning", date: "2027-03-10", focusDrills: [] } }, now), false);
  assert.equal(isUpcoming({ activity_date: "2027-03-11", payload: { durationMinutes: 0, category: "tréning", date: "2027-03-11", focusDrills: [] } }, now), true);
});

test("tournament sharing keeps links and categories, never personal data", () => {
  const payload = tournamentClubPayload({
    title: "Otvorené majstrovstvá Bratislavy",
    date: "2027-04-02",
    url: "https://example.test/t",
    registrationUrl: "https://example.test/r",
    categories: [{ label: "Dorast" }, { label: "Muži" }],
  });
  assert.equal(payload.category, "turnaj");
  assert.equal(payload.eventCategory, "Dorast, Muži");
  assert.match(payload.publicNote, /example\.test\/r/);
  assert.equal(Object.keys(payload).includes("placing"), false);
});
