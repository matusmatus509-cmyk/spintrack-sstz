import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  collectLeagueTeams,
  isWalkoverNotation,
  parseLeagueTable,
  parseScheduleMatches,
} from '../server/sstzScraper.js';

const row = ({
  position = '',
  clubId = '1',
  name = 'Klub A',
  played = 10,
  wins = 6,
  draws = 0,
  losts = 4,
  score = '60:40',
  points = 12,
  positionExtra = '',
  pointsCell = null,
  link = true,
  className = 'card__table table-row-animate',
} = {}) => `
<div class="${className}">
  <div class="card__table__pos">${position}${positionExtra}</div>
  ${link
    ? `<a href="/liga/test/rozpis-muzstva?club_id=${clubId}"><span class="card__table__team__title">${name}</span></a>`
    : `<div class="card__table__team__title">${name}</div>`}
  <div class="card__table__all">${played}</div>
  <div class="card__table__wins">${wins}</div>
  <div class="card__table__draws">${draws}</div>
  <div class="card__table__losts">${losts}</div>
  <div class="card__table__score">${score}</div>
  <div class="card__table__points">${pointsCell ?? points}</div>
</div>`;

const table = (...rows) => `<main><div class="card__table table-row-animate">${rows.join('')}</div></main>`;

test('league table keeps promotion and relegation teams rendered with badges or extra markup', () => {
  const html = table(
    row({position: '1.', clubId: '11', name: 'Postupujúci klub', positionExtra: '<span class="badge card__table__legend card__table__legend--up">↑</span>'}),
    row({position: '2.', clubId: '12', name: 'Klub v baráži', pointsCell: '<strong>12</strong>', positionExtra: '<svg class="icon-arrow-up"></svg>'}),
    row({position: '7.', clubId: '13', name: 'Zostupujúci klub', positionExtra: '<span class="badge card__table__legend card__table__legend--down">↓</span>'}),
    row({position: '8.', clubId: '14', name: 'Klub na dne tabuľky'}),
  );
  const {standings} = parseLeagueTable(html);
  assert.deepEqual(standings.map(r => r.clubName), [
    'Postupujúci klub',
    'Klub v baráži',
    'Zostupujúci klub',
    'Klub na dne tabuľky',
  ]);
  // Points must survive a badge or a nested element inside the cell.
  assert.equal(standings[1].points, 12);
  assert.equal(standings[0].wins, 6);
  assert.equal(standings[2].played, 10);
});

test('league table never drops a row without a position number or without a club link', () => {
  const html = table(
    row({position: '1.', clubId: '21', name: 'Prvý klub'}),
    row({position: '', clubId: '22', name: 'Klub bez poradia'}),
    row({position: '3.', clubId: '', name: 'Klub bez odkazu', link: false}),
  );
  const {standings} = parseLeagueTable(html);
  assert.deepEqual(standings.map(r => r.clubName), [
    'Prvý klub',
    'Klub bez poradia',
    'Klub bez odkazu',
  ]);
  assert.deepEqual(standings.map(r => r.position), [1, 0, 3]);
  const {clubs, extraTeams} = collectLeagueTeams({standings});
  assert.deepEqual(clubs.map(c => c.clubId), ['21', '22']);
  assert.deepEqual(extraTeams, ['Klub bez odkazu']);
});

test('a club published in the overall table and again in a promotion/relegation group appears once with its full record', () => {
  const html = table(
    row({position: '3.', clubId: '31', name: 'Klub A', played: 10, wins: 6, points: 12}),
    row({position: '1.', clubId: '31', name: 'Klub A', played: 14, wins: 9, points: 18}),
    row({position: '4.', clubId: '32', name: 'Klub B'}),
  );
  const {standings} = parseLeagueTable(html);
  assert.equal(standings.length, 2);
  assert.equal(standings[0].clubId, '31');
  assert.equal(standings[0].played, 14, 'the more complete record wins');
  assert.equal(standings[0].points, 18);
  assert.equal(standings[1].clubName, 'Klub B');
});

test('a promotion group and a relegation group keep their own table instead of interleaving numbered rows', () => {
  const html = [
    row({position: '1.', clubId: '51', name: 'Postup A'}),
    row({position: '2.', clubId: '52', name: 'Postup B'}),
    row({position: '3.', clubId: '53', name: 'Postup C'}),
    row({position: '4.', clubId: '54', name: 'Postup D'}),
    row({position: '1.', clubId: '61', name: 'Zostup A'}),
    row({position: '2.', clubId: '62', name: 'Zostup B'}),
    row({position: '3.', clubId: '63', name: 'Zostup C'}),
    row({position: '4.', clubId: '64', name: 'Zostup D'}),
  ].join('');
  const {standings} = parseLeagueTable(html);
  assert.equal(standings.length, 8, 'no team of a promotion or relegation group is lost');
  assert.deepEqual(standings.map(r => r.group), [1, 1, 1, 1, 2, 2, 2, 2]);
  assert.deepEqual(standings.map(r => r.clubName), [
    'Postup A', 'Postup B', 'Postup C', 'Postup D',
    'Zostup A', 'Zostup B', 'Zostup C', 'Zostup D',
  ]);
  const {clubs, extraTeams} = collectLeagueTeams({standings});
  assert.equal(clubs.length, 8);
  assert.deepEqual(extraTeams, []);
});

test('collectLeagueTeams merges table, profile links and fixture teams without duplicates', () => {
  const {clubs, extraTeams} = collectLeagueTeams({
    standings: [
      {clubId: '41', clubName: 'Klub A'},
      {clubId: '', clubName: 'Klub bez riadku'},
    ],
    linkClubs: [{clubId: '42', clubName: 'Klub B'}, {clubId: '41', clubName: 'Klub A'}],
    scheduleTeams: ['Klub A', 'Klub C', 'Klub C', '', 'SSTZ neuvádza tím'],
  });
  assert.deepEqual(clubs.map(c => c.clubId), ['41', '42']);
  assert.deepEqual(extraTeams, ['Klub bez riadku', 'Klub C']);
});

const scheduleMatch = ({id, home, away, homeScore = '', awayScore = '', extra = '', linked = true}) => `
<div class="mtchr__item" data-match_id="${id}">
  <span class="mtchr__num">${id.replace(/\D/g, '') || 1}.</span>
  <span class="mtchr__round__date">12.10.2026 10:00</span>
  ${linked
    ? `<a class="mtchr__home" href="/liga/test/rozpis-muzstva?club_id=1">${home}</a>
       <a class="mtchr__away" href="/liga/test/rozpis-muzstva?club_id=2">${away}</a>`
    : `<div class="mtchr__home">${home}</div><div class="mtchr__away">${away}</div>`}
  ${homeScore !== '' || awayScore !== '' ? `
  <a class="mtchr__home__score">${homeScore}</a>
  <a class="mtchr__away__score">${awayScore}</a>` : ''}
  ${extra}
</div>`;

test('fixture list parses walkovers as decided results and keeps teams published without a link', () => {
  const html = [
    scheduleMatch({id: '1001', home: 'Klub A', away: 'Klub B', homeScore: '6', awayScore: '3'}),
    scheduleMatch({id: '1002', home: 'Klub C', away: 'Klub D', homeScore: 'w.o.', awayScore: '', extra: '<span class="mtchr__state is-wo">WO</span>'}),
    scheduleMatch({id: '1003', home: 'Klub E', away: 'Klub F', homeScore: '0', awayScore: 'w'}),
    scheduleMatch({id: '1004', home: 'Klub G', away: 'Klub H', linked: false}),
    scheduleMatch({id: '1005', home: 'Klub I', away: 'Klub J'}),
  ].join('');
  const matches = parseScheduleMatches(html);
  assert.equal(matches.length, 5);
  const [played, walkover, symbolic, unlinked, upcoming] = matches;
  assert.equal(played.isPlayed, true);
  assert.equal(played.isWalkover, false);
  assert.equal(played.homeScore, '6');
  assert.equal(walkover.isWalkover, true);
  assert.equal(walkover.isPlayed, true, 'a walkover is a decided match even without set scores');
  assert.equal(walkover.homeScore, 'w.o.', 'SSTZ score text is preserved');
  assert.equal(symbolic.isWalkover, true);
  assert.equal(symbolic.isPlayed, true);
  assert.equal(unlinked.homeTeam, 'Klub G', 'teams without a profile link are not dropped');
  assert.equal(unlinked.awayTeam, 'Klub H');
  assert.equal(unlinked.isPlayed, false);
  assert.equal(upcoming.isPlayed, false);
  assert.equal(upcoming.protocolUrl, 'https://www.stolnytenis.info/zapas/1005');
});

test('league table keeps rows whose modifier classes are not in the default order', () => {
  const html = table(
    row({position: '1.', clubId: '71', name: 'Prvý klub', className: 'card__table card__table__up table-row-animate'}),
    row({position: '2.', clubId: '72', name: 'Stredný klub'}),
    row({position: '3.', clubId: '73', name: 'Posledný klub', className: 'card__table card__table__down'}),
  );
  const {standings} = parseLeagueTable(html);
  assert.deepEqual(standings.map(row => row.clubName), ['Prvý klub', 'Stredný klub', 'Posledný klub']);
  assert.deepEqual(standings.map(row => row.position), [1, 2, 3]);
});

test('current SSTZ fixture markup keeps team names and recognises the parent WO class', () => {
  const html = `
    <div class="mtchr row text-desc mtchr__win mtchr__wo" data-match_id="164135">
      <div class="mtchr__num">1.</div>
      <span class="mtchr__round__date">20.9.2026 10:00 (Ned)</span>
      <a class="mtchr__home" href="/liga/test/rozpis-muzstva?club_id=8287"><span>STK Kriváň</span></a>
      <a class="mtchr__score mtchr__home__score" href="/zapas/164135">18</a>
      <div class="mtchrwo"><div class="mtchrwo__text">wo</div></div>
      <a class="mtchr__score mtchr__away__score" href="/zapas/164135">0</a>
      <a class="mtchr__away" href="/liga/test/rozpis-muzstva?club_id=8300"><span>STK Vyhne B</span></a>
    </div>
    <div class="mtchr row text-desc mtchr__win " data-match_id="164136">
      <div class="mtchr__num">2.</div>
      <span class="mtchr__round__date">20.9.2026 10:00 (Ned)</span>
      <a class="mtchr__home" href="/liga/test/rozpis-muzstva?club_id=8288"><span>STO Brezno B</span></a>
      <a class="mtchr__score mtchr__home__score" href="/zapas/164136">11</a>
      <div class="mtchrwo"><div class="mtchrwo__text">wo</div></div>
      <a class="mtchr__score mtchr__away__score" href="/zapas/164136">7</a>
      <a class="mtchr__away" href="/liga/test/rozpis-muzstva?club_id=8299"><span>ŠKM Dudince A</span></a>
    </div>`;
  const matches = parseScheduleMatches(html);
  assert.equal(matches.length, 2);
  assert.deepEqual(matches.map(match => match.awayTeam), ['STK Vyhne B', 'ŠKM Dudince A']);
  assert.equal(matches[0].isWalkover, true);
  assert.equal(matches[0].isPlayed, true);
  assert.equal(matches[0].homeScore, '18');
  assert.equal(matches[0].awayScore, '0');
  assert.equal(matches[0].awayClubId, '8300');
  assert.equal(matches[1].isWalkover, false, 'the hidden mtchrwo label is not a WO result');
  assert.equal(matches[1].awayTeam, 'ŠKM Dudince A');
});

test('walkover notation is limited to the tokens SSTZ and the rest of the app already use', () => {
  for (const value of ['w.o.', 'W.O', 'w/o', 'wo', 'kont.', 'kontumácia', 'skreč', 'scr', 'w:0', '0:w']) {
    assert.equal(isWalkoverNotation(value), true, value);
  }
  for (const value of ['', '6:3', '3:0', '11:9', '60:40', 'Klub A']) {
    assert.equal(isWalkoverNotation(value), false, value);
  }
});
