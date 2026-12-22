import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalComparisonRows } from '../src/utils/leaderboard.ts';
import {
  photosForEquipment,
  photosForMatch,
  diaryPhotosNotInGallery,
  activityIdsForMatch,
} from '../src/utils/photoLinks.ts';
import { collectPlayedSingles } from '../src/utils/performance.ts';
import { publicActivity } from '../src/utils/community.ts';

const NOW = new Date('2026-12-15T12:00:00');
const act = (over) => ({
  id: over.id || 'a1',
  category: over.category || 'priatelsky',
  date: over.date || '2026-12-10',
  durationMinutes: over.durationMinutes ?? 60,
  focusDrills: over.focusDrills || [],
  location: over.location || 'Hala',
  visibility: 'private',
  addEquipmentWear: false,
  planned: false,
  createdAt: '2026-12-10T12:00:00Z',
  ...over,
});

test('local leaderboard keeps my wins distinct from opponent wins and never invents ELO for missing games', () => {
  const activities = [
    act({ id: 'm1', opponentName: 'Súper A', matchResult: 'WIN', matchScore: '3:1', date: '2026-12-01' }),
    act({ id: 'm2', opponentName: 'Súper A', matchResult: 'WIN', matchScore: '3:0', date: '2026-12-03' }),
    act({ id: 'm3', opponentName: 'Súper A', matchResult: 'LOSS', matchScore: '1:3', date: '2026-12-05' }),
    act({ id: 'm4', opponentName: 'Súper A', matchResult: 'WIN', matchScore: '3:2', date: '2026-12-08' }),
    act({ id: 'm5', opponentName: 'Súper B', matchResult: 'LOSS', matchScore: '0:3', date: '2026-12-10' }),
    act({ id: 'm6', opponentName: 'Súper B', matchResult: 'LOSS', matchScore: '2:3', date: '2026-12-11' }),
    act({ id: 'm7', opponentName: 'Budúci súper', matchResult: 'WIN', matchScore: '3:0', date: '2026-12-22' }), // future!
    act({ id: 'p1', category: 'tréning', planned: true, date: '2026-12-12', durationMinutes: 120 }),
    act({ id: 't1', category: 'tréning', planned: false, date: '2026-12-12', durationMinutes: 90 }),
  ];
  const played = collectPlayedSingles(activities, [], [], NOW);
  assert.equal(played.length, 6, 'future duel and trainings are not counted as played singles');

  const rivals = [
    { id: 'r1', name: 'Bez Zápasov', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'r2', name: 'Súper A', createdAt: '2026-12-01T10:00:00Z' }, // duplicate of an already present opponent must not be added twice
  ];
  const rows = buildLocalComparisonRows(played, {
    meName: 'Ja (Matúš)',
    initialElo: 1200,
    kFactor: 32,
    excludeWalkovers: true,
    activities,
    rivals,
    now: NOW,
  });

  assert.equal(rows.filter((r) => r.name === 'Súper A').length, 1, 'tracked rival with matches is not duplicated');
  const me = rows.find((r) => r.isMe);
  const a = rows.find((r) => r.name === 'Súper A');
  const b = rows.find((r) => r.name === 'Súper B');
  const ghost = rows.find((r) => r.name === 'Bez Zápasov');

  assert.equal(me.poolGames, 6);
  assert.equal(me.poolWins, 3);
  assert.equal(me.poolLosses, 3);
  assert.equal(me.monthWins, 3);
  assert.equal(me.monthPlayed, 6);
  assert.equal(me.monthTrainings, 1, 'only completed (non-planned) trainings count');
  assert.equal(me.monthMinutes, 90);

  // Opponent rows reflect what THEY achieved AGAINST ME (their wins are my losses to them!):
  assert.equal(a.poolGames, 4);
  assert.equal(a.poolWins, 1, 'Súper A beat me once, not 3 times');
  assert.equal(a.poolLosses, 3);
  assert.equal(a.poolWinRate, 25);
  assert.equal(a.monthWins, null, 'personal month summaries belong only to my row');
  assert.equal(a.monthTrainings, null);

  assert.equal(b.poolWins, 2);
  assert.equal(b.poolLosses, 0);

  assert.ok(ghost, 'tracked rival without duels is shown');
  assert.equal(ghost.elo, null, 'rival without duels has no fabricated ELO (UI renders –)');
  assert.equal(ghost.poolGames, 0);
});

test('photo link helpers resolve links via equipment, match, diary activity and imports are idempotent', () => {
  const photos = [
    { id: 'p-r1', category: 'equipment', title: 'Raketa 1', date: '2026-12-01', src: 'data:image/jpeg;base64,r1', equipmentType: 'racket', equipmentId: 'racket-1', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'p-r2', category: 'equipment', title: 'Raketa detail', date: '2026-12-02', src: 'data:image/jpeg;base64,r2', equipmentType: 'racket', equipmentId: 'racket-1', createdAt: '2026-12-02T10:00:00Z' },
    { id: 'p-b1', category: 'equipment', title: 'Drevo', date: '2026-12-03', src: 'data:image/jpeg;base64,b1', equipmentType: 'blade', equipmentId: 'blade-1', createdAt: '2026-12-03T10:00:00Z' },
    { id: 'p-m', category: 'match', title: 'Priamo ku zápasu', date: '2026-12-10', src: 'data:image/jpeg;base64,m', matchId: 'match-10', createdAt: '2026-12-10T10:00:00Z' },
    { id: 'p-act', category: 'match', title: 'Cez aktivitu', date: '2026-12-10', src: 'data:image/jpeg;base64,act', activityId: 'act-10', createdAt: '2026-12-11T10:00:00Z' },
    { id: 'p-diary-import', category: 'training', title: 'Import', date: '2026-12-11', src: 'data:image/jpeg;base64,tren', activityId: 'act-tr', createdAt: '2026-12-12T10:00:00Z' },
  ];

  const racketPhotos = photosForEquipment(photos, 'racket', 'racket-1');
  assert.deepEqual(racketPhotos.map((p) => p.id), ['p-r2', 'p-r1'], 'sorted newest first, blade photo excluded');
  assert.deepEqual(photosForEquipment(photos, 'blade', 'blade-1', 'p-b1').map((p) => p.id), ['p-b1']);

  const match = { id: 'match-10', sourceActivityId: 'act-10' };
  assert.deepEqual(activityIdsForMatch(match, [{ id: 'act-linked', linkedMatchId: 'match-10' }]).sort(), ['act-10', 'act-linked']);
  const matchPhotos = photosForMatch(photos, match, [{ id: 'act-linked', linkedMatchId: 'match-10' }]);
  assert.deepEqual(matchPhotos.map((p) => p.id).sort(), ['p-act', 'p-m'], 'both direct matchId and activityId link photos are shown once');

  const activities = [
    act({ id: 'act-tr', category: 'tréning', date: '2026-12-11', photos: ['data:image/jpeg;base64,tren', 'data:image/jpeg;base64,NEW'] }),
  ];
  const pending = diaryPhotosNotInGallery(activities, photos);
  assert.equal(pending.length, 1, 'already imported photo src for same activity is skipped');
  assert.equal(pending[0].src, 'data:image/jpeg;base64,NEW');

  const nextPhotos = [...photos, { id: 'p-new', category: 'training', title: 'Nová', date: '2026-12-11', src: 'data:image/jpeg;base64,NEW', activityId: 'act-tr', createdAt: '2026-12-12T12:00:00Z' }];
  assert.equal(diaryPhotosNotInGallery(activities, nextPhotos).length, 0, 'after import nothing remains pending');

  // Privacy: photos and private notes attached to diary activities must NEVER enter community payload.
  const privateAct = act({ id: 'act-tr', category: 'tréning', photos: ['data:image/jpeg;base64,tren'], privateNote: 'Tajný tréningový plán', publicNote: 'Pozdrav' });
  const shared = publicActivity(privateAct);
  assert.equal(shared.photos, undefined, 'publicActivity strips photos');
  assert.equal(shared.privateNote, undefined, 'publicActivity strips privateNote');
  assert.equal(shared.photoId, undefined, 'publicActivity has no photoId');
  assert.equal(shared.publicNote, 'Pozdrav');
});
