import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';

const get = (server, path) => new Promise((resolve, reject) => {
  http.get({hostname: '127.0.0.1', port: server.address().port, path}, response => {
    let body = ''; response.on('data', chunk => body += chunk);
    response.on('end', () => resolve({status: response.statusCode, body: JSON.parse(body)}));
  }).on('error', reject);
});

const standingsRow = ({position, clubId, name, points = 10, played = 8}) => `
<div class="card__table table-row-animate">
  <div class="card__table__pos">${position}</div>
  <a href="/liga/demo/rozpis-muzstva?club_id=${clubId}"><span class="card__table__team__title">${name}</span></a>
  <div class="card__table__all">${played}</div>
  <div class="card__table__wins">5</div>
  <div class="card__table__draws">0</div>
  <div class="card__table__losts">3</div>
  <div class="card__table__score">60:40</div>
  <div class="card__table__points"><strong>${points}</strong></div>
</div>`;

const tableHtml = `<main>
  ${standingsRow({position: '1.', clubId: '901', name: 'Postupujúci klub'})}
  ${standingsRow({position: '2.', clubId: '902', name: 'Klub v baráži', points: 9})}
  ${standingsRow({position: '3.', clubId: '903', name: 'Zostupujúci klub', points: 4})}
  <div class="card__table table-row-animate">
    <div class="card__table__pos"></div>
    <div class="card__table__team__title">Klub bez odkazu a poradia</div>
    <div class="card__table__all">6</div>
    <div class="card__table__points">3</div>
  </div>
</main>`;

const scheduleHtml = `<title>Demo liga | SSTZ</title>
<div data-match_id="7001">
  <span class="mtchr__num">1.</span>
  <span class="mtchr__round__date">12.10.2026 10:00</span>
  <a class="mtchr__home" href="/liga/demo/rozpis-muzstva?club_id=901">Postupujúci klub</a>
  <a class="mtchr__away" href="/liga/demo/rozpis-muzstva?club_id=903">Zostupujúci klub</a>
  <a class="mtchr__home__score">6</a>
  <a class="mtchr__away__score">3</a>
</div>
<div data-match_id="7002">
  <span class="mtchr__num">2.</span>
  <span class="mtchr__round__date">19.10.2026 10:00</span>
  <a class="mtchr__home" href="/liga/demo/rozpis-muzstva?club_id=902">Klub v baráži</a>
  <a class="mtchr__away" href="/liga/demo/rozpis-muzstva?club_id=904">Klub zo skupiny o zostup</a>
  <a class="mtchr__home__score">w.o.</a>
</div>`;

test('league API keeps every team including promotion/relegation rows and returns walkovers', async t => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  const {default: app} = await import('../server/index.js');
  if (previousNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousNodeEnv;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));

  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    if (url.pathname === '/liga/demo-league/tabulka') return new Response(tableHtml);
    if (url.pathname === '/liga/demo-league/rozpis') return new Response(scheduleHtml);
    if (url.pathname === '/liga/offline-league/tabulka') return new Response('unavailable', {status: 503});
    if (url.pathname === '/liga/missing-league/tabulka') return new Response('not found', {status: 404});
    return new Response('', {status: 500});
  });

  const league = await get(server, '/api/sstz/league/demo-league');
  assert.equal(league.status, 200);
  assert.deepEqual(league.body.standings.map(row => row.clubName), [
    'Postupujúci klub',
    'Klub v baráži',
    'Zostupujúci klub',
    'Klub bez odkazu a poradia',
  ]);
  assert.deepEqual(league.body.standings.map(row => row.points), [10, 9, 4, 3]);
  assert.deepEqual(league.body.clubs.map(club => club.clubId), ['901', '902', '903', '904']);
  assert.deepEqual(league.body.extraTeams, ['Klub bez odkazu a poradia']);
  const walkover = league.body.matches.find(match => match.id === '7002');
  assert.equal(walkover.isWalkover, true);
  assert.equal(walkover.isPlayed, true);
  assert.equal(walkover.homeScore, 'w.o.');
  assert.equal(walkover.awayTeam, 'Klub zo skupiny o zostup');
  assert.equal(walkover.awayClubId, '904');

  // An outage must not be reported as a missing league.
  const offline = await get(server, '/api/sstz/league/offline-league');
  assert.equal(offline.status, 502);
  assert.match(offline.body.error, /HTTP 503/);
  assert.doesNotMatch(offline.body.error, /not found/i);

  const missing = await get(server, '/api/sstz/league/missing-league');
  assert.equal(missing.status, 404);
  assert.match(missing.body.error, /HTTP 404/);
});
