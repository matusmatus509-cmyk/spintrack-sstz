import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOfficialRankingsHtml, getOfficialPlayerRankings } from '../server/sstzRankings.js';

const tableFixture = `<!doctype html><html><head><title>Očovan Matúš | SSTZ</title></head><body>
<h1>Očovan Matúš</h1>
<nav><table><tr><td>Ponuka</td><td>Domov</td></tr></table></nav>
<div class="info"><p>Rok narodenia</p><p>2011</p><p>Aktuálny klub</p><p>STK ŠKO Štúrovo</p></div>
<h2>Rebríčky</h2>
<h3>Slovenský rebríček - Muži</h3>
<table>
  <thead><tr><th>Poradie</th><th>Rebríček</th><th>Body</th></tr></thead>
  <tbody>
    <tr><td>142.</td><td>Slovenský rebríček - Muži</td><td>1 245</td></tr>
    <tr><td>—</td><td>Neohodnotený</td><td>–</td></tr>
  </tbody>
</table>
<h3>Slovenský rebríček - Dorastenci</h3>
<table>
  <thead><tr><th>Pozícia</th><th>Body</th></tr></thead>
  <tbody><tr><td>#12</td><td>982</td></tr></tbody>
</table>
</body></html>`;

test('parses real-number ranking table rows and skips non-numeric / nav rows', () => {
  const parsed = parseOfficialRankingsHtml(tableFixture, '80123');
  assert.equal(parsed.id, '80123');
  assert.equal(parsed.name, 'Očovan Matúš');
  assert.equal(parsed.birthYear, 2011);
  assert.equal(parsed.birthDate, undefined, 'a birth year alone is not a complete birth date');
  assert.equal(parsed.clubName, 'STK ŠKO Štúrovo');
  const men = parsed.rankings.find((r) => r.category === 'Slovenský rebríček - Muži');
  assert.ok(men, 'Muži category present');
  assert.equal(men.position, 142);
  assert.equal(men.points, 1245);
  const junior = parsed.rankings.find((r) => r.category === 'Slovenský rebríček - Dorastenci');
  assert.ok(junior, 'Dorastenci category present');
  assert.equal(junior.position, 12);
  assert.equal(junior.points, 982);
  assert.ok(!parsed.rankings.some((r) => r.category.includes('Neohodnotený')));
  assert.ok(!parsed.rankings.some((r) => r.category === 'Ponuka'));
});

test('keeps a complete official birth date when SSTZ publishes one', () => {
  const html = `<html><head><title>Ján Novák | SSTZ</title></head><body>
    <p><span>Dátum narodenia:</span> 21.12.2011</p>
    <h2>Rebríčky</h2>
  </body></html>`;
  const parsed = parseOfficialRankingsHtml(html, '123');
  assert.equal(parsed.birthDate, '2011-12-21');
  assert.equal(parsed.birthYear, 2011);
});

test('parses SSTZ card-header style blocks with span/p label-value markup', () => {
  const html = `<html><head><title>Kováč Peter | SSTZ</title></head><body>
  <div class="card"><div class="card-header"><h5>Slovenský rebríček - Mladší žiaci</h5></div>
    <div class="card-body">
      <p><span>Poradie:</span> 8</p>
      <p><span>Body:</span> 640</p>
      <p><span>Počet odohraných zápasov:</span> 45</p>
    </div>
  </div>
  <div class="card"><div class="card-header"><h5>Regionálny rebríček - Stredoslovenský</h5></div>
    <div class="card-body">
      <p>Miesto</p><p>3.</p>
      <p>Počet bodov</p><p>410</p>
    </div>
  </div></body></html>`;
  const parsed = parseOfficialRankingsHtml(html, '555');
  const j = parsed.rankings.find((r) => r.category.includes('Mladší žiaci'));
  assert.ok(j);
  assert.equal(j.position, 8);
  assert.equal(j.points, 640);
  assert.notEqual(j.points, 45, 'match count is never used as points');
  const reg = parsed.rankings.find((r) => r.category.includes('Regionálny'));
  assert.equal(reg.position, 3);
  assert.equal(reg.points, 410);
});

test('never invents 0 or fake numbers when page lists only category names', () => {
  const parsed = parseOfficialRankingsHtml('<html><head><title>Test | SSTZ</title></head><body><h2>Rebríčky</h2>Slovenský rebríček - Dorastenci</body></html>', '123');
  assert.deepEqual(parsed.rankings, []);
});

test('getOfficialPlayerRankings uses fixed official URL and returns links and checkedAt', async () => {
  let calledUrl = '';
  const result = await getOfficialPlayerRankings('424242', {
    readSource: async (url) => {
      calledUrl = url;
      return '<title>Ján Tester | SSTZ</title><h2>Rebríčky</h2><h3>Slovenský rebríček - Muži</h3><p><span>Poradie:</span> 22</p><p><span>Body:</span> 300</p>';
    },
  });
  assert.equal(calledUrl, 'https://www.sstz.sk/hraci/424242/rebricky');
  assert.equal(result.rankingsUrl, 'https://www.sstz.sk/hraci/424242/rebricky');
  assert.equal(result.profileUrl, 'https://www.sstz.sk/hraci/424242');
  assert.equal(result.rankings.length, 1);
  assert.equal(result.rankings[0].position, 22);
  assert.equal(result.rankings[0].points, 300);
  assert.ok(!Number.isNaN(Date.parse(result.checkedAt)));
  await assert.rejects(() => getOfficialPlayerRankings('123/../evil', { readSource: async () => '' }), /Neplatné/);
});

test('HTTP route /api/sstz/player/:id/rankings validates ID, calls sstz.sk and caches via guard', async (t) => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  const { default: app } = await import('../server/index.js');
  if (previous === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previous;

  const { once } = await import('node:events');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const requested = [];
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(String(input));
    requested.push(url.origin + url.pathname);
    assert.equal(url.hostname, 'www.sstz.sk', 'only official www.sstz.sk host');
    assert.equal(url.pathname, '/hraci/998877/rebricky');
    return new Response('<title>Cache Tester | SSTZ</title><h2>Rebríčky</h2><h3>Slovenský rebríček - Ženy</h3><p><span>Poradie:</span> 5</p><p><span>Body:</span> 777</p>', {
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  });

  const http = await import('node:http');
  const getLocal = (path) => new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: server.address().port, path }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, json: () => JSON.parse(body) }));
    }).on('error', reject);
  });

  const bad = await getLocal('/api/sstz/player/abc/rankings');
  assert.equal(bad.status, 400);

  const r1 = await getLocal('/api/sstz/player/998877/rankings');
  assert.equal(r1.status, 200);
  const j1 = r1.json();
  assert.equal(j1.name, 'Cache Tester');
  assert.equal(j1.rankings[0].position, 5);
  assert.equal(j1.rankings[0].points, 777);

  const r2 = await getLocal('/api/sstz/player/998877/rankings');
  assert.equal(r2.status, 200);
  assert.equal(requested.length, 1, 'second request served from sstzGuard cache');
});
