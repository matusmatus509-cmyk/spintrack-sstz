import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  collectPlayedSingles,
  summarizePeriod,
  personNameKey,
} from '../src/utils/performance.ts';
import { computeElo, eloDeltaBetween } from '../src/utils/elo.ts';
import { evaluateGoal } from '../src/utils/goals.ts';
import { buildReminderEntries, dueRemindersNow } from '../src/utils/reminders.ts';
import { buildPlayerCardData } from '../src/utils/playerCard.ts';
import { generateStatCardPdf } from '../src/utils/pdfExport.ts';
import { defaultCardPreferences, defaultEloSettings, defaultReminderPrefs } from '../src/utils/defaults.ts';
import { emptyAccountData, mergeLocalData, parseLocalDiary, publicActivity } from '../src/utils/community.ts';

const now = new Date('2026-12-15T10:00:00');

function training(id, date, minutes, planned = false) {
  return {
    id, category: 'tréning', planned, date, durationMinutes: minutes, focusDrills: ['FH'],
    location: 'Hala', visibility: 'private', addEquipmentWear: !planned, createdAt: date,
  };
}

const sampleActivities = [
  training('t-done-1', '2026-12-03', 60),
  training('t-done-2', '2026-12-10', 90),
  training('t-planned', '2026-12-20', 120, true),
  training('t-planned-old', '2026-12-04', 120, true), // planned flag still prevents counting!
  {
    id: 'act-m1', category: 'liga', date: '2026-12-02', durationMinutes: 0, planned: false,
    matchResult: 'WIN', matchScore: '3:1', opponentName: 'Kovác Ján', linkedMatchId: 'm-manual-1',
    focusDrills: [], location: '', visibility: 'private', addEquipmentWear: false, createdAt: '2026-12-02',
  },
  {
    id: 'act-m2', category: 'priatelsky', date: '2026-12-07', durationMinutes: 45, planned: false,
    matchResult: 'LOSS', matchScore: '1:3', opponentName: 'Szabo László',
    focusDrills: [], location: '', visibility: 'private', addEquipmentWear: false, createdAt: '2026-12-07',
  },
  {
    id: 'act-planned-match', category: 'liga', planned: true, date: '2026-12-18', durationMinutes: 0,
    matchResult: 'WIN', matchScore: '3:0', opponentName: 'Naplánovaný Súper',
    focusDrills: [], location: '', visibility: 'private', addEquipmentWear: false, createdAt: '2026-12-01',
  },
];

const sampleMatches = [
  {
    id: 'm-manual-1', date: '2.12.2026', opponentName: 'Kovác Ján', result: 'WIN', score: '3:1',
    sets: ['11:8', '9:11', '11:5', '11:7'], source: 'manual', isWalkover: false,
  },
  // Official SSTZ import of the exact same manual match -> manual duplicate suppressed.
  {
    id: 'sstz-1', date: '02.12.2026', opponentName: 'Kovác Ján', result: 'WIN', score: '3:1',
    setDetails: [
      { setNumber: 1, playerPoints: 11, opponentPoints: 8, display: '11:8', won: true },
      { setNumber: 2, playerPoints: 9, opponentPoints: 11, display: '9:11', won: false },
      { setNumber: 3, playerPoints: 11, opponentPoints: 5, display: '11:5', won: true },
      { setNumber: 4, playerPoints: 11, opponentPoints: 7, display: '11:7', won: true },
    ],
    leagueName: '1. liga', source: 'SSTZ', opponentId: 'league-id-999',
  },
  // Link via match.sourceActivityId (MatchRecord created from activity act-linked).
  {
    id: 'm-linked-src', date: '2026-12-05', opponentName: 'linked-act-player', result: 'WIN', score: '3:0',
    source: 'manual', sourceActivityId: 'act-linked', sets: [],
  },
  {
    id: 'act-linked', category: 'priatelsky', date: '2026-12-05', durationMinutes: 0, matchResult: 'WIN', matchScore: '3:0', opponentName: 'linked-act-player',
    focusDrills: [], location: '', visibility: 'private', addEquipmentWear: false, createdAt: '2026-12-05',
  },
  {
    id: 'm-team', date: '2026-12-08', opponentName: 'TJ Slovan B – Výsledok družstva (Tímový zápas)',
    result: 'WIN', score: '5:2', source: 'manual', isTeamResult: true, sets: [],
  },
  {
    id: 'm-tour-walkover', date: '2026-12-12', opponentName: 'Novák Martin', result: 'WIN', score: '3:0 wo (3:2)',
    tournamentName: 'Turnaj Piešťany', source: 'SSTZ_TOURNAMENT', isWalkover: true, sets: [],
  },
  {
    id: 'm-future', date: '2026-12-25', opponentName: 'Budúci Súper', result: 'WIN', score: '3:0',
    source: 'manual', sets: [],
  },
];

test('single source of truth excludes planned, team scores, future and deduplicates manual/SSTZ/activity links', () => {
  const played = collectPlayedSingles(sampleActivities, sampleMatches, [], now);
  const ids = played.map((p) => p.id);
  // m-manual-1 suppressed (merged with sstz-1 via mergeCandidates); sstz-1 present.
  assert.ok(!ids.includes('m-manual-1'), 'manual duplicate suppressed after SSTZ import');
  assert.ok(ids.includes('sstz-1'), 'official SSTZ record kept');
  assert.ok(!ids.includes('act-m1'), 'activity linked via linkedMatchId not duplicated');
  assert.ok(ids.includes('m-linked-src'), 'canonical MatchRecord with sourceActivityId kept');
  assert.equal(played.filter((p) => p.activityId === 'act-linked' && p.matchId === 'm-linked-src').length, 1);
  const linkedCount = played.filter((p) => p.opponentName === 'linked-act-player').length;
  assert.equal(linkedCount, 1, 'activity + its linked MatchRecord counted once');
  assert.ok(!ids.includes('act-planned-match'), 'planned diary activity with matchResult never counted');
  assert.ok(!ids.includes('m-team'), 'team fixture score never counted as personal singles');
  assert.ok(!ids.includes('m-future'), 'future date never counted');
  // Remaining: act-m2 (LOSS Dec 7), act-linked (WIN Dec 5), sstz-1 (WIN Dec 2), m-tour-walkover (WIN Dec 12)
  assert.equal(played.length, 4, `expected 4 personal duels, got: ${ids.join(', ')}`);
  assert.deepEqual(played.map((p) => p.date), ['2026-12-02', '2026-12-05', '2026-12-07', '2026-12-12']);

  const summary = summarizePeriod(played, sampleActivities, '2026-12-01', '2026-12-31', '2026-12-15');
  assert.equal(summary.played, 4);
  assert.equal(summary.wins, 3);
  assert.equal(summary.losses, 1);
  assert.equal(summary.trainings, 2, 'only completed trainings counted');
  assert.equal(summary.trainingMinutes, 150);
  assert.equal(summary.trainingHours, 2.5, 'planned training hours do not leak into goals/summary');
  assert.equal(summary.setsWon, 3);
  assert.equal(summary.setsLost, 1);
  assert.equal(summary.pointsWon, 42);
  assert.equal(summary.pointsLost, 31);
});

test('goal progress (20 wins per month / training hours / winRate) uses real completed data only', () => {
  const played = collectPlayedSingles(sampleActivities, sampleMatches, [], now);
  const goal = { id: 'g1', title: '20 výhier za mesiac', metric: 'wins', target: 20, period: 'month', month: '2026-12', createdAt: '2026-12-01' };
  const p = evaluateGoal(goal, played, sampleActivities, now);
  assert.equal(p.current, 3);
  assert.equal(p.percent, 15);
  assert.equal(p.periodLabel, 'december 2026');

  // Add 17 more wins in Dec before today (Dec 14) -> exactly 20.
  const extra = Array.from({ length: 17 }, (_, i) => ({
    id: `extra-${i}`, date: '2026-12-14', result: 'WIN', score: '3:0', opponentName: `Súper ${i}`,
    opponentKey: personNameKey(`Súper ${i}`), competition: 'Test', category: 'liga', source: 'manual',
    isSstz: false, isWalkover: false, setsWon: 3, setsLost: 0, pointsWon: 33, pointsLost: 10, hasSetDetails: true,
  }));
  const full = evaluateGoal(goal, [...played, ...extra], sampleActivities, now);
  assert.equal(full.current, 20);
  assert.equal(full.percent, 100);
  assert.equal(full.pace, 'completed');

  const hoursGoal = { id: 'g2', title: '10 hodín', metric: 'trainingMinutes', target: 10, period: 'month', month: '2026-12', createdAt: '2026-12-01' };
  const hp = evaluateGoal(hoursGoal, played, sampleActivities, now);
  assert.equal(hp.exactCurrent, 2.5, 'trainingMinutes goal sees 2.5 completed hours (not planned 4 more hours)');
  assert.equal(hp.unit, 'hodín tréningu');
});

test('ELO is chronological, symmetric, scope-aware and merges opponent names accent/order-independently', () => {
  const played = collectPlayedSingles(sampleActivities, sampleMatches, [], now);
  const settings = { ...defaultEloSettings, initialElo: 1200, opponentInitialElo: 1200, kFactor: 32, scope: 'all', includeWalkovers: false };
  const forward = computeElo(played, settings);
  const backward = computeElo([...played].reverse(), settings);
  assert.equal(forward.current, backward.current, 'array order never changes rating');
  assert.equal(backward.history.length, 3, 'walkover excluded by default in ELO');
  assert.deepEqual(backward.history.map((h) => h.date), ['2026-12-02', '2026-12-05', '2026-12-07']);
  assert.equal(forward.history[0].delta, 16, '1200 vs 1200 with K=32 gives +16 for a win');
  assert.equal(forward.history[0].after, 1216);
  assert.equal(forward.history[0].opponentAfter, 1184);

  const withWo = computeElo(played, { ...settings, includeWalkovers: true });
  assert.equal(withWo.games, 4, 'includeWalkovers toggle includes walkovers');
  const sstzOnly = computeElo(played, { ...settings, scope: 'sstz' });
  assert.ok(sstzOnly.history.every((h) => h.isSstz));
  const manualOnly = computeElo(played, { ...settings, scope: 'manual' });
  assert.ok(manualOnly.history.every((h) => !h.isSstz));
  assert.equal(eloDeltaBetween(forward.history, '2026-12-01', '2026-12-04', '2026-12-15'), forward.history[0].delta);

  // Different name spellings of same opponent share one opponent pool.
  const pool = computeElo(collectPlayedSingles([], [
    { id: 'pn-1', date: '2026-12-01', opponentName: 'Novák Peter', result: 'WIN', score: '3:1' },
    { id: 'pn-2', date: '2026-12-06', opponentName: 'peter novak', result: 'LOSS', score: '2:3' },
  ], [], now), settings);
  assert.equal(pool.opponents.length, 1, 'same person under different accent/case/order in one pool');
});

test('reminders from planned trainings, SSTZ schedule and custom items honor overrides and lead times', () => {
  const activities = [training('r-train', '2026-12-20', 60, true)];
  activities[0].startTime = '18:30';
  activities[0].title = 'Podvečerný tréning';
  const schedule = [
    { id: 'fix-1', round: '9. kolo', dateTime: '2026-12-19T17:00:00', homeTeam: 'Moje klubové družstvo', awayTeam: 'Hostia', homeScore: '', awayScore: '', isPlayed: false },
    { id: 'fix-played', round: '1. kolo', dateTime: '2026-12-01T17:00:00', homeTeam: 'A', awayTeam: 'B', homeScore: '5', awayScore: '3', isPlayed: true },
  ];
  const custom = [{ id: 'c1', title: 'Vymeniť poťah', date: '2026-12-16', time: '15:00', minutesBefore: 60, enabled: true, createdAt: '2026-12-10' }];
  const prefs = { ...defaultReminderPrefs, defaultLeadMinutes: 120 };
  const overrides = { 'activity:r-train': { minutesBefore: 30 } };
  const entries = buildReminderEntries(activities, schedule, custom, prefs, overrides);
  assert.equal(entries.length, 3, '2 unplayed/planned + 1 custom; played fixture excluded');
  const tr = entries.find((e) => e.key === 'activity:r-train');
  assert.equal(tr.time, '18:30');
  assert.equal(tr.minutesBefore, 30);
  assert.equal(tr.eventStartMs - tr.remindAtMs, 30 * 60_000);
  assert.equal(entries.find((e) => e.key === 'fixture:fix-1').minutesBefore, 120);

  // Custom reminder on 2026-12-16 15:00 with 60 min lead is due between 14:00 and 15:30.
  const dueAt = new Date('2026-12-16T14:10:00').getTime();
  const due = dueRemindersNow(entries, dueAt);
  assert.deepEqual(due.map((d) => d.key), ['custom:c1']);
});

test('buildPlayerCardData links SSTZ profile + personal data, and includes official rankings only when passed', () => {
  const played = collectPlayedSingles(sampleActivities, sampleMatches, [], now);
  const baseInput = {
    preferences: { ...defaultCardPreferences, month: '2026-12', periodMode: 'month' },
    activities: sampleActivities,
    matches: sampleMatches,
    doublesMatches: [],
    playedSingles: played,
    goals: [{ id: 'g1', title: '20 výhier', metric: 'wins', target: 20, period: 'month', month: '2026-12', createdAt: '2026-12-01' }],
    eloSettings: { ...defaultEloSettings, scope: 'all' },
    sstzProfile: {
      id: '5353024', name: 'Očovan Matúš', association: 'SSTZ', clubName: 'STK Lipany',
      singlesStats: { won: 10, played: 20, lost: 10, winRate: 50 },
      doublesStats: { won: 4, played: 10, lost: 6, winRate: 40 },
      lastSync: '2026-12-10T10:00:00Z',
      seasonsBreakdown: [{ season: '2025/26', slug: 'x', leagues: ['Dorast U19'], singles: 20, singlesWon: 10, singlesLost: 10, singlesWinRate: 50, doubles: 10, doublesWon: 4, doublesLost: 6, doublesWinRate: 40, total: 30 }],
    },
    tournamentProfile: null,
    now,
  };
  const noLive = buildPlayerCardData(baseInput);
  assert.equal(noLive.official, null, 'official block absent unless live rankings were provided');
  assert.equal(noLive.sstzCareer.connected, true);
  assert.equal(noLive.sstzCareer.clubName, 'STK Lipany');
  assert.equal(noLive.playerName, 'Očovan Matúš');

  const officialObj = {
    id: '998877', name: 'Očovan Matúš', rankings: [{ category: 'Slovenský rebríček - Muži', position: 142, points: 1245, details: {} }],
    rankingsUrl: 'https://www.sstz.sk/hraci/998877/rebricky', profileUrl: 'https://www.sstz.sk/hraci/998877', checkedAt: '2026-12-15T09:00:00.000Z',
  };
  const withLive = buildPlayerCardData({ ...baseInput, officialRankings: officialObj });
  assert.ok(withLive.official);
  assert.deepEqual(withLive.official.rankings[0], { category: 'Slovenský rebríček - Muži', position: '#142', points: '1245 bodov' });

  const fonts = {
    regular: fs.readFileSync(new URL('../public/fonts/DejaVuSans.ttf', import.meta.url)).toString('base64'),
    bold: fs.readFileSync(new URL('../public/fonts/DejaVuSans-Bold.ttf', import.meta.url)).toString('base64'),
  };
  return (async () => {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    for (const [cardData, expectOfficial] of [[noLive, false], [withLive, true]]) {
      const specialCard = {
        ...cardData,
        playerName: 'Žofia Červeňová Ľubeľová',
        clubText: 'Klub Hľadáčik Šaľa – Žilina Ňáno',
        note: 'Pokrok v podaniach s rotáciou a chôdzou – ľubovoľa',
      };
      const bytes = generateStatCardPdf(specialCard, fonts);
      assert.ok(bytes.length > 10000, 'PDF has real embedded font content');
      assert.equal(Buffer.from(bytes.slice(0, 5)).toString('ascii'), '%PDF-');
      const task = getDocument({ data: bytes, disableWorker: true, useSystemFonts: true });
      const doc = await task.promise;
      let text = '';
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        text += content.items.map((i) => i.str).join(' ') + ' ';
      }
      await task.destroy();
      assert.ok(text.includes('Žofia Červeňová Ľubeľová'), `name with diacritics extracted intact (${text.slice(0, 220)})`);
      assert.ok(text.includes('Ľubeľová') || text.includes('Šaľa'), 'special letters Ľ, Š survive');
      assert.ok(text.includes('Orientačné ELO SpinTrack') && text.includes('nie oficiálny rebríček SSTZ'), 'ELO disclaimer printed in PDF');
      assert.ok(text.includes('STK Lipany') || text.includes('20'), 'SSTZ profile data present');
      if (expectOfficial) {
        assert.ok(text.includes('Oficiálne rebríčky SSTZ'), 'official section printed when live data present');
        assert.ok(text.includes('1245') && text.includes('#142'));
        assert.ok(text.includes('sstz.sk/hraci/998877/rebricky'));
      } else {
        assert.ok(!text.includes('Oficiálne rebríčky SSTZ'), 'no fake official rankings block when live data missing');
      }
    }
  })();
});

test('community recovery keeps new hub state (goals, photos, eloSettings, reminders) idempotently and never shares photos', () => {
  const base = emptyAccountData();
  assert.ok(Array.isArray(base.goals) && Array.isArray(base.photos));
  assert.equal(base.leaderboardVisibility, 'private');
  const local = JSON.stringify({
    goals: [{ id: 'goal-1', title: '20 výhier', metric: 'wins', target: 20 }],
    photos: [{ id: 'ph-1', title: 'Raketa', category: 'equipment', src: 'data:image/jpeg;base64,abc' }],
    eloSettings: { initialElo: 1300 },
    playerRegistryId: '998877',
  });
  const parsed = parseLocalDiary(local);
  const first = mergeLocalData(emptyAccountData(), parsed);
  const second = mergeLocalData(first, parsed);
  assert.deepEqual(second, first, 'repeat local recovery never duplicates hub records');
  assert.equal(first.goals.length, 1);
  assert.equal(first.photos.length, 1);
  assert.equal(first.eloSettings.initialElo, 1300);
  assert.equal(first.eloSettings.kFactor, 32, 'missing eloSettings fields filled from defaults');
  assert.equal(first.playerRegistryId, '998877');

  // Sharing any diary activity still excludes photo references.
  const shared = publicActivity({ ...sampleActivities[0], photos: ['data:image/jpeg;base64,abc'] });
  assert.ok(!('photos' in shared) && !('privateNote' in shared));
});
