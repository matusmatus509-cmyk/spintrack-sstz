import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  exactAgeFromBirthDate,
  collectOpponentMatches,
  filterOpponentMatches,
  leagueStatsForKind,
  loadSstzOpponentData,
  searchSstzOpponentChoices,
  summarizeOpponentMatches,
} from '../src/utils/sstzOpponent.ts';

const official = { id: '123', name: 'Novák Ján', clubName: 'STK Test' };
const leaguePlayer = { id: '456', name: 'Ján Novák' };
const choice = { name: official.name, registryId: official.id, leagueId: leaguePlayer.id };

const rankings = {
  id: '123',
  name: 'Novák Ján',
  birthYear: 2011,
  rankings: [{ category: 'Slovenský rebríček - Muži', position: 12, points: 500, details: {} }],
  rankingsUrl: 'https://www.sstz.sk/hraci/123/rebricky',
  profileUrl: 'https://www.sstz.sk/hraci/123',
  checkedAt: '2026-12-21T10:00:00.000Z',
};

const league = {
  id: '456',
  name: 'Ján Novák',
  isAllSeasons: true,
  singlesStats: { played: 10, won: 7, lost: 3, winRate: 70 },
  doublesStats: { played: 4, won: 1, lost: 3, winRate: 25 },
  matches: [
    { id: 'l2', date: '11.10.2026', opponentName: 'Súper B', result: 'LOSS', score: '1:3', leagueName: '1. liga' },
    { id: 'l1', date: '2026-09-01', opponentName: 'Súper A', result: 'WIN', score: '3:0', leagueName: '1. liga' },
  ],
  doublesMatches: [
    { id: 'ld1', date: '2026-08-01', opponentPair: 'Pár X', partnerName: 'Partner', result: 'WIN', score: '3:1', leagueName: '1. liga' },
  ],
};

const tournaments = {
  id: '123',
  name: 'Novák Ján',
  complete: true,
  matches: [
    { id: 't1', date: '2026-10-20', tournamentName: 'Open Test', opponentName: 'Súper T', result: 'WIN', score: '3:2', sets: [] },
  ],
  doublesMatches: [
    { id: 'td1', date: '2026-07-01', tournamentName: 'Open Test', opponentPair: 'Pár Y', partnerName: 'Partner T', result: 'LOSS', score: '1:3', sets: [] },
  ],
};

const readAll = async (url) => {
  if (url.includes('/rankings')) return rankings;
  if (url.includes('/tournaments/player/')) return tournaments;
  if (url.includes('allSeasons=true')) return league;
  throw new Error(`Neočakávaná URL: ${url}`);
};

test('search pairs registry and league IDs only for a unique full-name player', async () => {
  const paths = [];
  const result = await searchSstzOpponentChoices('Ján Novák', async (url) => {
    paths.push(url);
    if (url.includes('/tournaments/search')) return { players: [official] };
    return { players: [leaguePlayer] };
  });
  assert.equal(result.choices.length, 1);
  assert.equal(result.choices[0].registryId, '123');
  assert.equal(result.choices[0].leagueId, '456');
  assert.deepEqual(result.warnings, []);
  assert.ok(paths.some((url) => url.includes('/api/sstz/tournaments/search')));
  assert.ok(paths.some((url) => url.includes('/api/sstz/search')));
});

test('normalizes numeric source IDs before pairing and loading a player', async () => {
  const result = await searchSstzOpponentChoices('Ján Novák', async (url) => {
    if (url.includes('/tournaments/search')) return { players: [{ ...official, id: 123 }] };
    return { players: [{ ...leaguePlayer, id: 456 }] };
  });
  assert.equal(result.choices[0].registryId, '123');
  assert.equal(result.choices[0].leagueId, '456');
  const data = await loadSstzOpponentData(
    { name: official.name, registryId: 123, leagueId: 456 },
    readAll,
  );
  assert.equal(data.rankings.id, '123');
  assert.equal(data.league.id, '456');
});

test('search keeps available source when the other source is unavailable', async () => {
  const result = await searchSstzOpponentChoices('Novák', async (url) => {
    if (url.includes('/tournaments/search')) throw new Error('register offline');
    return { players: [leaguePlayer] };
  });
  assert.equal(result.choices.length, 1);
  assert.equal(result.choices[0].leagueId, '456');
  assert.equal(result.choices[0].registryId, undefined);
  assert.equal(result.warnings.length, 1);
  const errorPayload = await searchSstzOpponentChoices('Novák', async (url) => {
    if (url.includes('/tournaments/search')) return { players: [], error: 'register offline' };
    return { players: [leaguePlayer] };
  });
  assert.equal(errorPayload.choices[0].leagueId, '456');
  assert.equal(errorPayload.warnings.length, 1);
  await assert.rejects(
    () => searchSstzOpponentChoices('Novák', async () => { throw new Error('offline'); }),
    /offline/,
  );
});

test('opponent data combines real league and tournament rows and applies singles/doubles filters', async () => {
  const data = await loadSstzOpponentData(choice, readAll);
  assert.equal(data.rankings.birthYear, 2011);
  assert.equal(data.league.id, '456');
  assert.equal(data.tournaments.id, '123');
  assert.equal(data.matches.length, 5);
  assert.deepEqual(data.warnings, []);

  const all = filterOpponentMatches(data.matches, 'all');
  const singles = filterOpponentMatches(data.matches, 'singles');
  const doubles = filterOpponentMatches(data.matches, 'doubles');
  assert.equal(all.length, 5);
  assert.equal(singles.length, 3);
  assert.equal(doubles.length, 2);
  assert.ok(singles.every((match) => match.kind === 'singles'));
  assert.ok(doubles.every((match) => match.kind === 'doubles'));
  assert.equal(all[0].id, 'tournament-singles-t1', 'newest match is first');
  assert.deepEqual(summarizeOpponentMatches(singles), { played: 3, won: 2, lost: 1, winRate: 67 });
  assert.equal(leagueStatsForKind(league, 'singles').winRate, 70, 'published league total is preserved');
  assert.equal(leagueStatsForKind({ singlesStats: { played: 0, won: 0, winRate: 0 } }, 'singles').winRate, null);
  assert.equal(leagueStatsForKind({ singlesStats: { played: null, won: null } }, 'singles'), null);
  assert.equal(leagueStatsForKind({ singlesStats: { played: 10, won: 7, winRate: null } }, 'singles').winRate, 70);
  assert.equal(leagueStatsForKind({ singlesStats: { played: 10, won: 7, winRate: 200 } }, 'singles').winRate, 70);
  const now = new Date('2026-12-21T10:00:00Z');
  assert.equal(exactAgeFromBirthDate('2011-12-21', now), 15, 'birthday on the current date counts');
  assert.equal(exactAgeFromBirthDate('22.12.2011', now), 14, 'birthday later this year is not counted yet');
  assert.equal(exactAgeFromBirthDate('2011', now), null, 'a birth year alone never becomes an estimated age');
  assert.equal(exactAgeFromBirthDate('2011-02-30', now), null);
  assert.equal(exactAgeFromBirthDate(null), null);
  assert.equal(exactAgeFromBirthDate('2999-01-01', now), null);
});

test('a failed source does not hide other authentic data, but wrong-player responses are rejected', async () => {
  const partial = await loadSstzOpponentData(choice, async (url) => {
    if (url.includes('/rankings')) throw new Error('rankings offline');
    return readAll(url);
  });
  assert.equal(partial.rankings, null);
  assert.equal(partial.league.id, '456');
  assert.equal(partial.tournaments.id, '123');
  assert.equal(partial.matches.length, 5);
  assert.equal(partial.warnings.length, 1);

  const wrong = await loadSstzOpponentData(choice, async (url) => {
    if (url.includes('/rankings')) return { ...rankings, name: 'Iný Hráč' };
    if (url.includes('/tournaments/player/')) return { ...tournaments, complete: false };
    return { ...league, name: 'Iný Hráč' };
  });
  assert.equal(wrong.rankings, null);
  assert.equal(wrong.league, null);
  assert.equal(wrong.tournaments, null);
  assert.deepEqual(wrong.matches, []);
  assert.equal(wrong.warnings.length, 3);
});

test('malformed match rows are not turned into invented results', () => {
  const matches = collectOpponentMatches(
    { matches: [null, { id: 'bad', date: '2026-01-01', result: 'DRAW', score: '3:0' }], doublesMatches: [] },
    { matches: [{ id: 'ok', date: '2026-01-02', opponentName: 'Reálny súper', result: 'WIN', score: '3:0' }], doublesMatches: [] },
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].opponent, 'Reálny súper');
});
