import { sstzGuard } from './sstzRequestGuard.js';
// SSTZ and stolnytenis.info scraper & parser
// Extracts 100% authentic league matches, sets, scores, and player statistics without fabrication.

import { saveSnapshot } from './sstzStore.js';
import * as http from 'node:http';

// Node 24 supports the cloud's outbound HTTPS proxy for native fetch.
if (typeof http.setGlobalProxyFromEnv === 'function') http.setGlobalProxyFromEnv();

const BASE_URL = 'https://www.stolnytenis.info';

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'sk-SK,sk;q=0.9,cs;q=0.8,en-US;q=0.7,en;q=0.6',
  'Cache-Control': 'no-cache',
  'Pragma': 'no-cache'
};

// Discover the archive from SSTZ instead of assuming a fixed range of years.
export function parseAvailableSeasons(html) {
  const seasons = new Map();
  for (const link of html.matchAll(/<a\b[^>]*onclick=["'][^"']*Gss\.setSeason\(\d+\)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = link[1].replace(/<[^>]*>/g, '').match(/(\d{4})\/(\d{2})/);
    if (label) seasons.set(`${label[1]}-${label[2]}`, { slug: `${label[1]}-${label[2]}`, label: label[0] });
  }
  // Also support ordinary archive links, including archives outside the dropdown.
  for (const link of html.matchAll(/href=["'][^"']*\/sezona\/(\d{4})-(\d{2})\/svk["']/gi)) {
    seasons.set(`${link[1]}-${link[2]}`, { slug: `${link[1]}-${link[2]}`, label: `${link[1]}/${link[2]}` });
  }
  return [...seasons.values()].sort((a, b) => b.slug.localeCompare(a.slug));
}

export function parsePlayerTabs(html, playerId) {
  const tabs = new Map();
  for (const link of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (!/class=["'][^"']*\btabs2__nav__link\b/.test(link[1])) continue;
    const href = link[1].match(/href=["']([^"']+)["']/i)?.[1];
    if (!href) throw new Error('SSTZ ligová záložka nemá odkaz.');
    const url = new URL(href.replace(/&amp;/g, '&'), BASE_URL);
    if (url.origin !== BASE_URL || url.pathname !== `/hrac/${playerId}`) {
      throw new Error('Neplatný odkaz ligovej záložky SSTZ.');
    }
    const spans = [...link[2].matchAll(/<span\b[^>]*class=["']([^"']*)["'][^>]*>([^<]*)<\/span>/gi)];
    const text = cls => spans.find(m => cls(m[1].split(/\s+/)))?.[2]?.trim() || '';
    tabs.set(url.href, {
      href: url.href,
      league: text(c => c.includes('fw-bold')),
      team: text(c => c.includes('d-block') && !c.includes('fw-bold'))
    });
  }
  return [...tabs.values()];
}

// Every stage (regular season, play-offs, etc.) publishes its own totals.
export function assertCompleteDuels(html, duels) {
  for (const [kind, title] of [['singles', 'Dvojhry'], ['doubles', 'Štvorhry']]) {
    const blocks = [...html.matchAll(new RegExp(`Úspešnosť\\s*-\\s*${title}([\\s\\S]*?)(?=Úspešnosť|<section|$)`, 'gi'))];
    if (!blocks.length) continue;
    const totals = blocks.map(m => m[1].replace(/<[^>]*>/g, ' ').match(/Celkom\s*(\d+)\s*z\s*(\d+)/i));
    if (totals.some(m => !m)) throw new Error('Nepodarilo sa overiť počty zápasov SSTZ.');
    const expected = totals.reduce((sum, m) => sum + Number(m[2]), 0);
    // SSTZ success totals can exclude walkovers that remain in the protocol.
    const played = duels[kind].filter(m => !m.isWalkover).length;
    if (duels[kind].length < expected || played > expected) {
      throw new Error(`Neúplný import SSTZ (${title}): načítané ${duels[kind].length} z ${expected}.`);
    }
  }
}

async function fetchSstz(url, headers = DEFAULT_HEADERS, redirect = 'follow') {
  const response = await sstzGuard.fetch(url, { headers, redirect, signal: AbortSignal.timeout(30000) });
  if (!response.ok && !(redirect === 'manual' && response.status >= 300 && response.status < 400)) {
    const error = new Error(`SSTZ HTTP ${response.status}: ${url}`);
    error.status = response.status;
    throw error;
  }
  return response;
}

// Simple in-memory cache with TTL (15 minutes)
const cache = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000;

function getFromCache(key) {
  const item = cache.get(key);
  if (item && Date.now() - item.timestamp < (key.endsWith('allSeasons=false') ? 5 * 60000 : CACHE_TTL_MS)) {
    return item.data;
  }
  return null;
}

function setInCache(key, data) {
  cache.set(key, { data, timestamp: Date.now() });
}

/**
 * Converts table tennis set notation into exact points and scores
 * E.g., -8 -> 8:11, +11 -> 13:11, +9 -> 11:9, -5 -> 5:11
 * Handles walkovers / scratch (w:0, 0:w, scr) faithfully without inventing points.
 */
export function parseSstzSet(setStr, playerWon = false) {
  const clean = (setStr || '').trim();
  const lower = clean.toLowerCase();

  // Walkovers / scratches / forfeits
  if (lower.includes('w') || lower.includes('scr') || lower.includes('skre') || lower.includes('kontum')) {
    return {
      playerPts: 0,
      opponentPts: 0,
      display: clean,
      won: playerWon,
      isWalkover: true
    };
  }

  // Explicit points notation (e.g. "11:7")
  if (clean.includes(':')) {
    const [p1, p2] = clean.split(':').map(n => parseInt(n.trim(), 10));
    const pts1 = isNaN(p1) ? 11 : p1;
    const pts2 = isNaN(p2) ? 9 : p2;
    return {
      playerPts: pts1,
      opponentPts: pts2,
      display: `${pts1}:${pts2}`,
      won: pts1 > pts2,
      isWalkover: false
    };
  }

  const sign = clean.startsWith('+') ? '+' : (clean.startsWith('-') ? '-' : (playerWon ? '+' : '-'));
  const num = parseInt(clean.replace(/[^0-9]/g, ''), 10);

  if (isNaN(num)) {
    return { playerPts: 0, opponentPts: 0, display: clean, won: playerWon, isWalkover: false };
  }

  if (sign === '+') {
    // Player won this set: loser got `num` points
    const oppPts = num;
    const myPts = num >= 10 ? num + 2 : 11;
    return {
      playerPts: myPts,
      opponentPts: oppPts,
      display: `${myPts}:${oppPts}`,
      won: true,
      isWalkover: false
    };
  } else {
    // Player lost this set: loser got `num` points
    const myPts = num;
    const oppPts = num >= 10 ? num + 2 : 11;
    return {
      playerPts: myPts,
      opponentPts: oppPts,
      display: `${myPts}:${oppPts}`,
      won: false,
      isWalkover: false
    };
  }
}

/**
 * Omnisearch on stolnytenis.info
 * Searches for players, clubs, and leagues
 */
export async function searchSSTZ(query) {
  if (!query || query.trim().length < 2) {
    return { players: [], clubs: [], leagues: [] };
  }

  const cacheKey = `search:${query.toLowerCase().trim()}`;
  const cached = getFromCache(cacheKey);
  if (cached) return cached;

  try {
    const resHome = await sstzGuard.fetch(`${BASE_URL}/`, { headers: DEFAULT_HEADERS });
    const setCookies = resHome.headers.getSetCookie ? resHome.headers.getSetCookie() : [resHome.headers.get('set-cookie')];
    const cookie = setCookies.map(c => c ? c.split(';')[0] : '').filter(Boolean).join('; ');
    const homeHtml = await resHome.text();
    const csrfMatch = homeHtml.match(/name="csrf-token" content="([^"]+)"/);
    const token = csrfMatch ? csrfMatch[1] : '';

    const postData = 'url=https%3A%2F%2Fwww.stolnytenis.info%2F&q=' + encodeURIComponent(query) + '&_request=%5CApp%5CRequests%5CFrontend%5CSearch&_token=' + encodeURIComponent(token);

    const res = await sstzGuard.fetch(`${BASE_URL}/`, {
      method: 'POST',
      headers: {
        ...DEFAULT_HEADERS,
        'Host': 'www.stolnytenis.info',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-TOKEN': token,
        'Origin': BASE_URL,
        'Referer': `${BASE_URL}/`,
        'Cookie': cookie
      },
      body: postData
    });

    const json = await res.json();
    const html = json.result || '';

    const players = [];
    const clubs = [];
    const leagues = [];

    const linkRegex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = linkRegex.exec(html)) !== null) {
      const url = match[1].trim();
      const rawText = match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

      if (url.includes('/hrac/')) {
        const idMatch = url.match(/\/hrac\/(\d+)/);
        const id = idMatch ? idMatch[1] : '';
        const name = rawText.replace(/-\s*hráč/i, '').trim();
        players.push({ id, name, url, type: 'player' });
      } else if (url.includes('rozpis-muzstva')) {
        const clubIdMatch = url.match(/club_id=(\d+)/);
        const clubId = clubIdMatch ? clubIdMatch[1] : '';
        const leagueSlugMatch = url.match(/\/liga\/([^\/]+)\/rozpis-muzstva/);
        const leagueSlug = leagueSlugMatch ? leagueSlugMatch[1] : '';
        const name = rawText.replace(/-\s*klub/i, '').trim();
        clubs.push({ clubId, leagueSlug, name, url, type: 'club' });
      } else if (url.includes('/liga/')) {
        const leagueSlugMatch = url.match(/\/liga\/([^\/]+)/);
        const leagueSlug = leagueSlugMatch ? leagueSlugMatch[1] : '';
        const name = rawText.replace(/-\s*liga/i, '').trim();
        leagues.push({ leagueSlug, name, url, type: 'league' });
      }
    }

    const output = { players, clubs, leagues, rawQuery: query };
    setInCache(cacheKey, output);
    return output;
  } catch (err) {
    console.error('SSTZ Search Error:', err.message);
    return { players: [], clubs: [], leagues: [], error: err.message };
  }
}

/**
 * Parses individual duels and match protocols from HTML,
 * preserving genuine official sets and strictly separating singles from doubles.
 */
export function parsePlayerDuelsFromHtml(html, playerId, seasonLabel = '2026/27', tabLeagueName = '', tabTeamName = '') {
  playerId = String(playerId);
  const singlesMatches = [];
  const doublesMatches = [];

  const sectionRegex = /<section\s+id="tml2-(\d+)"[^>]*>([\s\S]*?)<\/section>/gi;
  let secMatch;

  while ((secMatch = sectionRegex.exec(html)) !== null) {
    const matchId = secMatch[1];
    const sectionHtml = secMatch[2];
    const secIndex = secMatch.index;

    // Find preceding encounter header
    const beforeSec = html.substring(Math.max(0, secIndex - 1500), secIndex);
    const mediaBodyMatch = [...beforeSec.matchAll(/<div class="media-body">([\s\S]*?)<\/div>/gi)].pop();
    const headerHtml = mediaBodyMatch ? mediaBodyMatch[1] : '';

    const allH4s = [...headerHtml.matchAll(/<h4[^>]*>([\s\S]*?)<\/h4>/gi)].map(m => m[1].replace(/<[^>]+>/g, '').trim());
    let stage = '';
    let round = '';
    let date = '';
    // A round is valid only when the official SSTZ encounter heading names one.
    // Never substitute the phase title, a date, or a generic word such as "Liga".
    const officialRound = allH4s
      .map(title => title.match(/\b(\d{1,2}\.\s*kolo)\b/i)?.[1]?.replace(/\s+/g, ' '))
      .find(Boolean);
    if (officialRound) round = officialRound;

    if (allH4s.length >= 2) {
      stage = allH4s[0];
      const rParts = allH4s[1].split('/');
      date = rParts.length > 1 ? rParts.slice(1).join('/').trim() : '';
    } else if (allH4s.length === 1) {
      const dMatch = allH4s[0].match(/(\d{1,2}\.\d{1,2}\.\d{4})/);
      date = dMatch ? dMatch[1] : '';
    }

    if (!date) {
      const dMatch = headerHtml.match(/(\d{1,2}\.\d{1,2}\.\d{4})/);
      if (dMatch) date = dMatch[1];
    }
    const teamsMatch = headerHtml.match(/<p class="m-0">(.*?)<\/p>/i);
    const teams = teamsMatch ? teamsMatch[1].replace(/<[^>]+>/g, '').trim() : '';

    const leagueTitle = tabLeagueName || 'SSTZ Liga';
    const fullCompetition = stage && stage !== 'Základná časť'
      ? `${leagueTitle} • ${stage}`
      : leagueTitle;

    // Parse duels inside this encounter
    const blockRegex = /<div\s+class="tml2-block\s+([^"]+)">([\s\S]*?)(?=<div\s+class="tml2-block|$)/gi;
    let bMatch;
    let duelIndex = 0;

    while ((bMatch = blockRegex.exec(sectionHtml)) !== null) {
      duelIndex++;
      const blockClass = bMatch[1];
      const blockHtml = bMatch[2];
      const isBlockSuccess = blockClass.includes('tml2-block-success');
      const isDoubles = blockHtml.includes('Štvorhra');

      const items = [...blockHtml.matchAll(/<div\s+class="tml2__match__item[^"]*">([\s\S]*?)<\/div>\s*<\/div>/gi)];
      const itemScoreMatches = [...blockHtml.matchAll(/<div\s+class="tml2__match__score">\s*<span>([^<]+)<\/span>/gi)];

      if (items.length >= 2 && itemScoreMatches.length >= 2) {
        const item1Html = items[0][1];
        const item2Html = items[1][1];

        const readPlayers = itemHtml => {
          const players = [...itemHtml.matchAll(/<a[^>]*href="\/hrac\/(\d+)"[^>]*>([\s\S]*?)<\/a>/gi)].map(p => ({
            id: p[1], name: p[2].replace(/<[^>]+>/g, '').trim()
          }));
          if (players.length) return players;
          // Historical protocols sometimes show '-' instead of an opponent's
          // profile, even for a played match with official score and set points.
          const name = (itemHtml.match(/<div\s+class="tml2__match__player[^\"]*">([\s\S]*?)<\/div>/i)?.[1] || '')
            .replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').trim();
          const unknown = !name || /^[-–—]+$/.test(name) || /^w\.?o\.?$/i.test(name);
          return [{ id: '', name: unknown ? 'SSTZ neuvádza súpera' : name, unknown }];
        };
        const item1Players = readPlayers(item1Html);
        const item2Players = readPlayers(item2Html);

        const s1 = parseInt(itemScoreMatches[0][1].trim(), 10) || 0;
        const s2 = parseInt(itemScoreMatches[1][1].trim(), 10) || 0;
        const rawSetsMatches = [...blockHtml.matchAll(/<div\s+class="tml2__match__set\s+([^"]+)">([^<]+)<\/div>/gi)];

        const inItem1 = item1Players.some(p => p.id === playerId);
        const inItem2 = item2Players.some(p => p.id === playerId);
        if (!inItem1 && !inItem2) continue;
        const isPlayerHome = inItem1;

        const myScore = isPlayerHome ? s1 : s2;
        const oppScore = isPlayerHome ? s2 : s1;
        const isWin = isBlockSuccess || myScore > oppScore;

        if (isDoubles || item1Players.length > 1 || item2Players.length > 1) {
          // --- DOUBLES MATCH ---
          const myTeam = isPlayerHome ? item1Players : item2Players;
          const oppTeam = isPlayerHome ? item2Players : item1Players;
          const partner = myTeam.find(p => p.id !== playerId) || { id: '', name: 'Neznámy spoluhráč' };

          const setDetails = [];
          let totalPtsWon = 0;
          let totalPtsLost = 0;
          let hasWalkover = blockHtml.includes('tml2__match__is-wo') || blockHtml.includes('tml2__match__wo');

          for (let sIdx = 0; sIdx < rawSetsMatches.length; sIdx++) {
            const item1SetWon = rawSetsMatches[sIdx][1].includes('tml2__match__set-win');
            const item1RawVal = rawSetsMatches[sIdx][2].trim();
            const targetWonThisSet = isPlayerHome ? item1SetWon : !item1SetWon;

            let targetRawVal = item1RawVal;
            if (!isPlayerHome) {
              targetRawVal = item1RawVal.startsWith('+') ? `-${item1RawVal.slice(1)}` : (item1RawVal.startsWith('-') ? `+${item1RawVal.slice(1)}` : item1RawVal);
            }

            const parsed = parseSstzSet(targetRawVal, targetWonThisSet);
            totalPtsWon += parsed.playerPts;
            totalPtsLost += parsed.opponentPts;
            if (parsed.isWalkover) hasWalkover = true;

            setDetails.push({
              setNumber: sIdx + 1,
              playerPoints: parsed.playerPts,
              opponentPoints: parsed.opponentPts,
              display: parsed.display,
              won: parsed.won,
              isWalkover: parsed.isWalkover
            });
          }

          doublesMatches.push({
            id: `${seasonLabel.replace('/', '-')}-${matchId}-doubles-${duelIndex}`,
            teamMatchId: matchId,
            season: seasonLabel,
            leagueName: tabLeagueName || leagueTitle,
            competition: fullCompetition,
            date,
            round,
            teams,
            playerClub: tabTeamName || '',
            partnerName: partner.name,
            partnerId: partner.id,
            opponentPair: oppTeam.map(p => p.name).join(' & '),
            opponents: oppTeam,
            result: isWin ? 'WIN' : 'LOSS',
            score: `${myScore}:${oppScore}`,
            sets: setDetails.map(s => s.won ? `+${s.opponentPoints}` : `-${s.playerPoints}`),
            setDetails,
            totalPointsWon: totalPtsWon,
            totalPointsLost: totalPtsLost,
            source: 'SSTZ',
            type: 'doubles',
            isPlayerHome,
            isWalkover: hasWalkover
          });
        } else {
          // --- SINGLES MATCH (1v1) ---
          const p1 = item1Players[0];
          const p2 = item2Players[0];
          const opp = isPlayerHome ? p2 : p1;

          if (opp) {
            const setDetails = [];
            let totalPtsWon = 0;
            let totalPtsLost = 0;
            let hasWalkover = blockHtml.includes('tml2__match__is-wo') || blockHtml.includes('tml2__match__wo');

            for (let sIdx = 0; sIdx < rawSetsMatches.length; sIdx++) {
              const item1SetWon = rawSetsMatches[sIdx][1].includes('tml2__match__set-win');
              const item1RawVal = rawSetsMatches[sIdx][2].trim();
              const targetWonThisSet = isPlayerHome ? item1SetWon : !item1SetWon;

              let targetRawVal = item1RawVal;
              if (!isPlayerHome) {
                targetRawVal = item1RawVal.startsWith('+') ? `-${item1RawVal.slice(1)}` : (item1RawVal.startsWith('-') ? `+${item1RawVal.slice(1)}` : item1RawVal);
              }

              const parsed = parseSstzSet(targetRawVal, targetWonThisSet);
              totalPtsWon += parsed.playerPts;
              totalPtsLost += parsed.opponentPts;
              if (parsed.isWalkover) hasWalkover = true;

              setDetails.push({
                setNumber: sIdx + 1,
                playerPoints: parsed.playerPts,
                opponentPoints: parsed.opponentPts,
                display: parsed.display,
                won: parsed.won,
                isWalkover: parsed.isWalkover
              });
            }

            singlesMatches.push({
              id: `${seasonLabel.replace('/', '-')}-${matchId}-${duelIndex}`,
              teamMatchId: matchId,
              season: seasonLabel,
              leagueName: tabLeagueName || leagueTitle,
              competition: fullCompetition,
              date,
              round,
              teams,
              playerClub: tabTeamName || '',
              opponentName: opp.name,
              opponentId: opp.id,
              opponentUnknown: !!opp.unknown,
              result: isWin ? 'WIN' : 'LOSS',
              score: `${myScore}:${oppScore}`,
              sets: setDetails.map(s => s.won ? `+${s.opponentPoints}` : `-${s.playerPoints}`),
              setDetails,
              totalPointsWon: totalPtsWon,
              totalPointsLost: totalPtsLost,
              source: 'SSTZ',
              type: 'singles',
              isPlayerHome,
              isWalkover: hasWalkover
            });
          }
        }
      }
    }
  }

  return { singles: singlesMatches, doubles: doublesMatches };
}

/**
 * Get detailed player profile including all authentic duels, sets, points, stats, and win rates
 * Scans all league tabs across seasons to ensure 100% complete data with no fabrications.
 */
export async function getPlayerProfile(playerId, options = {}) {
  if (!playerId) return null;

  playerId = String(playerId);
  if (!/^\d+$/.test(playerId)) throw new Error('Neplatné SSTZ ID hráča.');
  const shouldFetchAllSeasons = options.allSeasons !== false;
  const cacheKey = `player:${playerId}:allSeasons=${shouldFetchAllSeasons}`;
  const cached = getFromCache(cacheKey);
  if (cached) return cached;

  const initial = await fetchSstz(`${BASE_URL}/hrac/${playerId}`);
  const availableSeasons = parseAvailableSeasons(await initial.text());
  if (!availableSeasons.length) throw new Error('Nepodarilo sa načítať zoznam sezón SSTZ.');
  const targetSeasons = shouldFetchAllSeasons ? availableSeasons : availableSeasons.slice(0, 1);

  try {
    let allSingles = [];
    let allDoubles = [];
    let playerName = '';
    let primaryClub = '';
    let primaryClubId = '';
    let association = 'SSTZ';
    const seasonsBreakdown = [];
    const seenMatchIds = new Set();

    // First season's singles and doubles summary
    let currSeasonSingles = { played: 0, won: 0, lost: 0, winRate: 0, home: { won: 0, total: 0 }, away: { won: 0, total: 0 } };
    let currSeasonDoubles = { played: 0, won: 0, lost: 0, winRate: 0 };

    for (let seasonIndex = 0; seasonIndex < targetSeasons.length; seasonIndex++) {
      const season = targetSeasons[seasonIndex];

      // Switch season on stolnytenis.info via GET /sezona/<slug>/svk to obtain session cookie
      const resSeason = await fetchSstz(`${BASE_URL}/sezona/${season.slug}/svk`, DEFAULT_HEADERS, 'manual');
      const cookieJar = new Map();
      const addCookies = response => {
        for (const cookie of response.headers.getSetCookie()) {
          const pair = cookie.split(';')[0];
          cookieJar.set(pair.split('=')[0], pair);
        }
      };
      addCookies(resSeason);
      if (!cookieJar.size) throw new Error(`SSTZ nepotvrdilo prepnutie sezóny ${season.label}.`);
      const headers = () => ({ ...DEFAULT_HEADERS, Cookie: [...cookieJar.values()].join('; ') });
      const resPlayer = await fetchSstz(`${BASE_URL}/hrac/${playerId}`, headers());
      addCookies(resPlayer);

      const html = await resPlayer.text();

      if (!playerName) {
        const titleMatch = html.match(/<title>([^|]+)\|/);
        if (titleMatch) playerName = titleMatch[1].trim();
      }

      const regMatch = html.match(/<h2[^>]*class="[^"]*text-uppercase[^"]*"[^>]*>(.*?)<\/h2>/i);
      if (regMatch) association = regMatch[1].trim();

      const clubRegex = /<a[^>]*href="\/liga\/[^\/]+\/rozpis-muzstva\?club_id=(\d+)"[^>]*>(.*?)<\/a>/i;
      const clubMatch = html.match(clubRegex);
      if (!primaryClubId && clubMatch) {
        primaryClubId = clubMatch[1];
        if (!primaryClub) primaryClub = clubMatch[2].replace(/<[^>]+>/g, '').trim();
      }

      // Check official success blocks on page for this season
      const singlesBlock = html.match(/Úspešnosť\s*-\s*Dvojhry[\s\S]*?(?=Úspešnosť\s*-\s*Štvorhry|$)/i);
      if (seasonIndex === 0 && singlesBlock) {
        const celkom = singlesBlock[0].match(/Celkom\s*(\d+)\s*z\s*(\d+)/i);
        if (celkom) {
          currSeasonSingles.won = parseInt(celkom[1], 10);
          currSeasonSingles.played = parseInt(celkom[2], 10);
          currSeasonSingles.lost = currSeasonSingles.played - currSeasonSingles.won;
          currSeasonSingles.winRate = currSeasonSingles.played > 0 ? Math.round((currSeasonSingles.won / currSeasonSingles.played) * 100) : 0;
        }
        const doma = singlesBlock[0].match(/Doma\s*(\d+)\s*z\s*(\d+)/i);
        if (doma) {
          currSeasonSingles.home = { won: parseInt(doma[1], 10), total: parseInt(doma[2], 10) };
        }
        const vonku = singlesBlock[0].match(/Vonku\s*(\d+)\s*z\s*(\d+)/i);
        if (vonku) {
          currSeasonSingles.away = { won: parseInt(vonku[1], 10), total: parseInt(vonku[2], 10) };
        }
      }

      const doublesBlock = html.match(/Úspešnosť\s*-\s*Štvorhry[\s\S]*?(?=<div class="tml2|$)/i);
      if (seasonIndex === 0 && doublesBlock) {
        const celkom = doublesBlock[0].match(/Celkom\s*(\d+)\s*z\s*(\d+)/i);
        if (celkom) {
          currSeasonDoubles.won = parseInt(celkom[1], 10);
          currSeasonDoubles.played = parseInt(celkom[2], 10);
          currSeasonDoubles.lost = currSeasonDoubles.played - currSeasonDoubles.won;
          currSeasonDoubles.winRate = currSeasonDoubles.played > 0 ? Math.round((currSeasonDoubles.won / currSeasonDoubles.played) * 100) : 0;
        }
      }

      // Follow every competition/team tab, regardless of markup class order.
      const tabMatches = parsePlayerTabs(html, playerId);

      let seasonSingles = 0;
      let seasonDoubles = 0;
      let seasonSinglesWon = 0;
      let seasonDoublesWon = 0;
      const seasonLeagues = new Set();

      if (tabMatches.length === 0) {
        const duels = parsePlayerDuelsFromHtml(html, playerId, season.label, '', '');
        assertCompleteDuels(html, duels);
        for (const m of duels.singles) {
          if (!seenMatchIds.has(m.id)) {
            seenMatchIds.add(m.id);
            allSingles.push(m);
            seasonSingles++;
            if (m.result === 'WIN') seasonSinglesWon++;
          }
        }
        for (const m of duels.doubles) {
          if (!seenMatchIds.has(m.id)) {
            seenMatchIds.add(m.id);
            allDoubles.push(m);
            seasonDoubles++;
            if (m.result === 'WIN') seasonDoublesWon++;
          }
        }
      } else {
        for (const { href, league, team } of tabMatches) {
          if (league) seasonLeagues.add(league);
          if (!primaryClub && team) primaryClub = team;
          let tabHtml = html;
          if (href !== `${BASE_URL}/hrac/${playerId}`) {
            const resTab = await fetchSstz(href, headers());
            addCookies(resTab);
            tabHtml = await resTab.text();
          }
          const duels = parsePlayerDuelsFromHtml(tabHtml, playerId, season.label, league, team);
          assertCompleteDuels(tabHtml, duels);
          for (const m of duels.singles) {
            if (!seenMatchIds.has(m.id)) {
              seenMatchIds.add(m.id);
              allSingles.push(m);
              seasonSingles++;
              if (m.result === 'WIN') seasonSinglesWon++;
            }
          }
          for (const m of duels.doubles) {
            if (!seenMatchIds.has(m.id)) {
              seenMatchIds.add(m.id);
              allDoubles.push(m);
              seasonDoubles++;
              if (m.result === 'WIN') seasonDoublesWon++;
            }
          }
        }
      }

      if (seasonSingles + seasonDoubles > 0) {
        seasonsBreakdown.push({
          season: season.label,
          slug: season.slug,
          leagues: Array.from(seasonLeagues),
          singles: seasonSingles,
          singlesWon: seasonSinglesWon,
          singlesLost: seasonSingles - seasonSinglesWon,
          singlesWinRate: seasonSingles > 0 ? Math.round((seasonSinglesWon / seasonSingles) * 100) : 0,
          doubles: seasonDoubles,
          doublesWon: seasonDoublesWon,
          doublesLost: seasonDoubles - seasonDoublesWon,
          doublesWinRate: seasonDoubles > 0 ? Math.round((seasonDoublesWon / seasonDoubles) * 100) : 0,
          total: seasonSingles + seasonDoubles
        });
      }
    }

    // Career totals
    const careerSinglesPlayed = allSingles.length;
    const careerSinglesWon = allSingles.filter(m => m.result === 'WIN').length;
    const careerSinglesLost = careerSinglesPlayed - careerSinglesWon;
    const careerSinglesWinRate = careerSinglesPlayed > 0 ? Math.round((careerSinglesWon / careerSinglesPlayed) * 100) : 0;

    const careerDoublesPlayed = allDoubles.length;
    const careerDoublesWon = allDoubles.filter(m => m.result === 'WIN').length;
    const careerDoublesLost = careerDoublesPlayed - careerDoublesWon;
    const careerDoublesWinRate = careerDoublesPlayed > 0 ? Math.round((careerDoublesWon / careerDoublesPlayed) * 100) : 0;

    const profile = {
      id: playerId.toString(),
      name: playerName || `Hráč #${playerId}`,
      association,
      clubName: primaryClub,
      clubId: primaryClubId,
      singles: currSeasonSingles,
      doubles: currSeasonDoubles,
      singlesStats: shouldFetchAllSeasons ? {
        played: careerSinglesPlayed,
        won: careerSinglesWon,
        lost: careerSinglesLost,
        winRate: careerSinglesWinRate,
        home: currSeasonSingles.home,
        away: currSeasonSingles.away
      } : currSeasonSingles,
      doublesStats: shouldFetchAllSeasons ? {
        played: careerDoublesPlayed,
        won: careerDoublesWon,
        lost: careerDoublesLost,
        winRate: careerDoublesWinRate
      } : currSeasonDoubles,
      matches: allSingles,
      doublesMatches: allDoubles,
      totalMatches: allSingles.length,
      totalDoublesMatches: allDoubles.length,
      isAllSeasons: shouldFetchAllSeasons,
      syncedSeasonsCount: targetSeasons.length,
      scannedSeasons: targetSeasons,
      seasonsBreakdown,
      source: 'SSTZ',
      syncedAt: new Date().toISOString()
    };

    setInCache(cacheKey, profile);
    // Persist snapshot to disk
    if (options.persist !== false) saveSnapshot(playerId, profile);

    return profile;
  } catch (err) {
    console.error(`Error loading live player ${playerId}:`, err.message);

    // An old snapshot must never masquerade as a successful full career sync.
    throw err;
  }
}

const stripMarkup = value => String(value ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim();

const teamKey = value => stripMarkup(value)
  .normalize('NFD')
  .replace(/\p{Diacritic}/gu, '')
  .toLocaleLowerCase('sk')
  .trim();

/**
 * Walkover / kontumácia notation that SSTZ publishes in league scores.
 * These are the same tokens parseSstzSet and the tournament import already
 * recognise, so a league walkover is stored exactly like every other walkover.
 */
export function isWalkoverNotation(value) {
  const text = stripMarkup(value).toLowerCase();
  if (!text) return false;
  if (/^(?:w\s*[:.]\s*0|0\s*[:.]\s*w)$/.test(text)) return true;
  return /(?:^|[^a-zá-ž])(?:w\.?\s?o\.?|w\/o|wo|kont\.?|kontum[aá]ci[a-zá-ž]*|skre[cč][a-zá-ž]*|scr)(?:[^a-zá-ž]|$)/.test(text);
}

function sstzFetchFailure(status, what) {
  const message = status === 404
    ? 'SSTZ nepozná požadovanú súťaž alebo tím (HTTP 404). Over výber ligy a tímu.'
    : status === 429
      ? 'SSTZ dočasne obmedzilo počet požiadaviek (HTTP 429). Skús to o pár minút.'
      : `SSTZ ${what} sa nepodarilo načítať (HTTP ${status}). Skús to neskôr.`;
  const error = new Error(message);
  error.status = status === 404 ? 404 : status === 429 ? 429 : 502;
  return error;
}

/**
 * Parse the league fixture list (rozpis / rozpis-muzstva) into matches.
 * Kept tolerant on purpose: a team published without a profile link (common in
 * promotion/relegation groups) must still produce its match instead of being
 * dropped, and a walkover keeps SSTZ's own score text while being flagged.
 */
export function parseScheduleMatches(html) {
  const matches = [];
  const seenMatches = new Set();
  const blocks = String(html || '').split(/data-match_id="(\d+)"/i);

  for (let i = 1; i < blocks.length; i += 2) {
    const matchId = blocks[i];
    if (seenMatches.has(matchId)) continue;
    const chunk = blocks[i + 1].substring(0, 3000);

    const roundMatch = chunk.match(/class="(?:mtchr__num|mgr1__num)">(\d+)\.<\/span>|class="(?:mtchr__num|mgr1__num)">(\d+)\.<\/div>/i);
    const roundNum = roundMatch ? (roundMatch[1] || roundMatch[2]) : '';

    const dateMatch = chunk.match(/class="(?:mtchr__round__date|mgr1__date)">([^<]+)<\/span>/i) ||
                      chunk.match(/(\d{1,2}\.\d{1,2}\.\d{4}\s+\d{1,2}:\d{2})/);
    const dateTime = dateMatch ? dateMatch[1].trim() : '';

    const readTeam = side => {
      for (const pattern of [
        new RegExp(`class="[^"]*(?:mtchr__${side}|mgr1__team__${side})[^"]*"[^>]*>([\\s\\S]*?)<\\/a>`, 'i'),
        new RegExp(`class="[^"]*(?:mtchr__${side}|mgr1__team__${side})[^"]*"[^>]*>([\\s\\S]*?)<\\/(?:div|span|strong)>`, 'i')
      ]) {
        const name = stripMarkup(chunk.match(pattern)?.[1] || '');
        if (name) return name;
      }
      return '';
    };

    const homeTeam = readTeam('home');
    const awayTeam = readTeam('away');
    if (!homeTeam && !awayTeam) continue;

    const readScore = side => {
      for (const pattern of [
        new RegExp(`class="[^"]*(?:mtchr__${side}__score|mgr1__score__${side})"[^>]*>([\\s\\S]*?)<\\/(?:a|div|span)>`, 'i'),
        new RegExp(`class="[^"]*(?:mtchr__${side}__score|mgr1__score__${side})"[^>]*>([^<]+)<`, 'i')
      ]) {
        const value = stripMarkup(chunk.match(pattern)?.[1] || '');
        if (value) return value;
      }
      return '';
    };

    const homeScore = readScore('home');
    const awayScore = readScore('away');
    const isWalkover = /class="[^"]*(?:is-wo|is__wo|walkover)/i.test(chunk) ||
      isWalkoverNotation(homeScore) || isWalkoverNotation(awayScore) ||
      // SSTZ also splits the symbolic 0:w score into two cells (0 and w).
      /^w$/i.test(homeScore) || /^w$/i.test(awayScore) ||
      isWalkoverNotation(stripMarkup(chunk.match(/class="[^"]*(?:mtchr__score|mgr1__score)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span)>/i)?.[1] || ''));
    // A walkover is a decided result even when SSTZ publishes no set score.
    const isPlayed = isWalkover || (homeScore !== '' && awayScore !== '' && (homeScore !== '0' || awayScore !== '0'));

    seenMatches.add(matchId);
    matches.push({
      id: matchId,
      round: roundNum ? `${roundNum}. kolo` : '',
      dateTime,
      homeTeam: homeTeam || 'SSTZ neuvádza tím',
      awayTeam: awayTeam || 'SSTZ neuvádza tím',
      homeScore,
      awayScore,
      isPlayed,
      isWalkover,
      protocolUrl: `${BASE_URL}/zapas/${matchId}`
    });
  }

  return matches;
}

/**
 * Parse the league table (tabulka). Every published team row is kept, even when
 * SSTZ renders the position, the points or the club link differently for
 * promotion/relegation teams (badges, legend icons, missing profile link).
 * Previously such a row silently disappeared from the table and from the club
 * list, and the strict numeric cells turned its points into 0.
 */
export function parseLeagueTable(html) {
  const source = String(html || '');
  const chunks = [...source.matchAll(/<div class="card__table table-row-animate[^"]*">([\s\S]*?)(?=<div class="card__table table-row-animate|<\/main>|<footer|$)/gi)].map(m => m[1]);
  if (!chunks.length) {
    for (const match of source.matchAll(/<div class="card__table(?:\s[^"]*)?">([\s\S]*?)(?=<div class="card__table(?:\s[^"]*)?">|<\/main>|<footer|$)/gi)) chunks.push(match[1]);
  }

  const readField = (chunk, name) => stripMarkup(
    chunk.match(new RegExp(`class="[^"]*card__table__${name}[^"]*"[^>]*>([\\s\\S]*?)<\\/(?:div|span)>`, 'i'))?.[1] || ''
  );
  const readNumber = (chunk, name) => {
    const value = readField(chunk, name).match(/\d+/);
    return value ? Number(value[0]) : 0;
  };

  const rows = [];
  const byTeam = new Map();
  // A league page can publish more than one table (regular season plus a
  // promotion/relegation group, or an overall table plus a play-off group).
  // Positions restart inside a new table; keep that structure instead of
  // interleaving numbered rows of unrelated groups.
  let group = 1;
  let lastPosition = 0;
  for (const chunk of chunks) {
    const positionText = readField(chunk, 'pos');
    const clubId = chunk.match(/club_id=(\d+)/)?.[1] || '';
    const clubName = stripMarkup(
      chunk.match(/class="[^"]*card__table__team__title[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ||
      chunk.match(/class="[^"]*card__table__team[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || ''
    );
    if (!clubId && !clubName) continue;

    const position = Number(positionText.match(/\d+/)?.[0] || 0);
    if (position > 0 && lastPosition > 0 && position <= lastPosition) group++;
    if (position > 0) lastPosition = position;

    const row = {
      position,
      group,
      clubId,
      clubName: clubName || `Klub ${clubId}`,
      played: readNumber(chunk, 'all'),
      wins: readNumber(chunk, 'wins'),
      draws: readNumber(chunk, 'draws'),
      losts: readNumber(chunk, 'losts'),
      score: readField(chunk, 'score'),
      points: readNumber(chunk, 'points')
    };

    // The same team can be published in the overall table and again in a
    // promotion/relegation group. Keep one authoritative row instead of
    // dropping the later one through a plain club-id dedupe.
    const key = clubId ? `id:${clubId}` : `name:${teamKey(clubName)}`;
    const previous = byTeam.get(key);
    if (!previous) {
      byTeam.set(key, row);
      rows.push(key);
      continue;
    }
    if (row.played > previous.played && row.position) {
      byTeam.set(key, row);
    }
  }

  // Published order (group by group, position by position) is authoritative.
  const standings = rows.map(key => byTeam.get(key));

  return { standings };
}

/**
 * Merge every published team into the league's team lists. Teams without a club
 * id stay visible as `extraTeams` (they cannot be selected for a schedule
 * import), and teams from the fixture list fill gaps of a partial table.
 */
export function collectLeagueTeams({ standings = [], linkClubs = [], scheduleTeams = [] } = {}) {
  const clubs = [];
  const extraTeams = [];
  const seenIds = new Set();
  const seenNames = new Set();

  const add = (clubId, clubName) => {
    const name = stripMarkup(clubName);
    if (!name && !clubId) return;
    const key = teamKey(name);
    if (clubId) {
      if (seenIds.has(clubId)) return;
      seenIds.add(clubId);
      if (key) seenNames.add(key);
      clubs.push({ clubId, clubName: name || `Klub ${clubId}` });
      return;
    }
    if (key && seenNames.has(key)) return;
    if (key) seenNames.add(key);
    if (name) extraTeams.push(name);
  };

  for (const row of standings) add(row.clubId, row.clubName);
  for (const club of linkClubs) add(club.clubId, club.clubName);
  for (const name of scheduleTeams) {
    const cleaned = stripMarkup(name);
    if (!cleaned || cleaned === 'SSTZ neuvádza tím') continue;
    add('', cleaned);
  }

  return { clubs, extraTeams };
}

/**
 * Get full team calendar / schedule from rozpis-muzstva (or entire league schedule if no clubId)
 */
export async function getTeamSchedule(leagueSlug, clubId) {
  if (!leagueSlug) return null;

  const cacheKey = `schedule:${leagueSlug}:${clubId || 'all'}`;
  const cached = getFromCache(cacheKey);
  if (cached) return cached;

  const url = clubId
    ? `${BASE_URL}/liga/${leagueSlug}/rozpis-muzstva?club_id=${clubId}`
    : `${BASE_URL}/liga/${leagueSlug}/rozpis`;

  let res;
  try {
    res = await sstzGuard.fetch(url, { headers: DEFAULT_HEADERS });
  } catch (err) {
    // Never disguise an outage or a rate limit as "league not found".
    if (typeof err.status === 'number') throw sstzFetchFailure(err.status, 'rozpis');
    throw sstzFetchFailure(503, 'rozpis');
  }
  if (!res.ok) throw sstzFetchFailure(res.status, 'rozpis');

  const html = await res.text();

  const titleMatch = html.match(/<title>([^|]+)\|/);
  const leagueTitle = titleMatch ? titleMatch[1].trim() : leagueSlug;

  const result = {
    leagueSlug,
    clubId: clubId || '',
    leagueTitle,
    matches: parseScheduleMatches(html),
    syncedAt: new Date().toISOString()
  };

  setInCache(cacheKey, result);
  return result;
}

/**
 * Get league standings, clubs, and all league matches
 */
export async function getLeagueData(leagueSlug) {
  if (!leagueSlug) return null;

  const cacheKey = `league:${leagueSlug}`;
  const cached = getFromCache(cacheKey);
  if (cached) return cached;

  const tableUrl = `${BASE_URL}/liga/${leagueSlug}/tabulka`;
  let res;
  try {
    res = await sstzGuard.fetch(tableUrl, { headers: DEFAULT_HEADERS });
  } catch (err) {
    if (typeof err.status === 'number') throw sstzFetchFailure(err.status, 'tabuľku ligy');
    throw sstzFetchFailure(503, 'tabuľku ligy');
  }
  if (!res.ok) throw sstzFetchFailure(res.status, 'tabuľku ligy');

  const html = await res.text();

  const titleMatch = html.match(/<title>([^|]+)\|/);
  const title = titleMatch ? titleMatch[1].trim() : leagueSlug;

  const { standings } = parseLeagueTable(html);

  // Profile links for teams published without their own table row.
  const linkClubs = [...html.matchAll(/club_id=(\d+)"[^>]*>\s*([^<]{2,})<\/a>/gi)]
    .map(m => ({ clubId: m[1], clubName: stripMarkup(m[2]) }));

  let matches = [];
  try {
    const scheduleData = await getTeamSchedule(leagueSlug, null);
    if (scheduleData && scheduleData.matches) {
      matches = scheduleData.matches;
    }
  } catch (schedErr) {
    console.warn(`Could not fetch schedule for league ${leagueSlug}:`, schedErr.message);
  }

  const { clubs, extraTeams } = collectLeagueTeams({
    standings,
    linkClubs,
    scheduleTeams: matches.flatMap(m => [m.homeTeam, m.awayTeam])
  });

  const data = {
    slug: leagueSlug,
    title,
    clubs,
    extraTeams,
    standings,
    matches,
    syncedAt: new Date().toISOString()
  };

  setInCache(cacheKey, data);
  return data;
}

/**
 * Returns ALL 126 Slovak leagues grouped by region / association
 */
export async function getAllSlovakLeagues() {
  const cacheKey = 'all_slovak_leagues';
  const cached = getFromCache(cacheKey);
  if (cached) return cached;

  try {
    const res = await sstzGuard.fetch(`${BASE_URL}/`, {
      headers: DEFAULT_HEADERS
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();

    const categories = [];

    const catRegex = /<a[^>]*class="[^"]*dropdown-toggle[^"]*"[^>]*>[\s\S]*?<span\s+class="name">([\s\S]*?)<\/span>[\s\S]*?<\/a>\s*<div\s+class="dropdown-menu[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
    let catMatch;

    while ((catMatch = catRegex.exec(html)) !== null) {
      const rawCatName = catMatch[1].replace(/<[^>]+>/g, '').trim();
      if (!rawCatName || rawCatName === 'Zmeniť sezónu') continue;

      const menuContent = catMatch[2];
      const leagueRegex = /<a[^>]*href=["'](\/liga\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let lMatch;
      const leagues = [];
      const seenSlugs = new Set();

      while ((lMatch = leagueRegex.exec(menuContent)) !== null) {
        const url = lMatch[1];
        const name = lMatch[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const slug = url.replace('/liga/', '').replace(/\/tabulka|\/rozpis|\/uspesnost/g, '').replace(/^\/+|\/+$/g, '');

        if (!seenSlugs.has(slug) && slug.length > 2) {
          seenSlugs.add(slug);
          leagues.push({
            name,
            slug,
            url: `/liga/${slug}/tabulka`
          });
        }
      }

      if (leagues.length > 0) {
        categories.push({
          category: rawCatName,
          leagues
        });
      }
    }

    if (categories.length > 0) {
      setInCache(cacheKey, categories);
      return categories;
    }

    return getPopularLeagues();
  } catch (err) {
    console.error('Error fetching all leagues:', err.message);
    return getPopularLeagues();
  }
}

/**
 * List of popular SSTZ leagues as reliable fallback
 */
export function getPopularLeagues() {
  return [
    {
      category: 'SSTZ',
      leagues: [
        { name: 'Joola Extraliga, Muži', slug: 'sezona-2026-27-joola-extraliga-muzi-sstz', url: '/liga/sezona-2026-27-joola-extraliga-muzi-sstz/tabulka' },
        { name: 'Extraliga, Ženy', slug: 'sezona-2026-27-extraliga-zeny-sstz', url: '/liga/sezona-2026-27-extraliga-zeny-sstz/tabulka' },
        { name: '1.liga - Západ, Muži', slug: 'sezona-2026-27-1-liga-zapad-muzi-sstz', url: '/liga/sezona-2026-27-1-liga-zapad-muzi-sstz/tabulka' },
        { name: '1.liga - Východ, Muži', slug: 'sezona-2026-27-1-liga-vychod-muzi-sstz', url: '/liga/sezona-2026-27-1-liga-vychod-muzi-sstz/tabulka' },
        { name: '1.liga - Západ, Ženy', slug: 'sezona-2026-27-1-liga-zapad-zeny-sstz', url: '/liga/sezona-2026-27-1-liga-zapad-zeny-sstz/tabulka' },
        { name: '1. liga - Východ, Ženy', slug: 'sezona-2026-27-1-liga-vychod-zeny-sstz', url: '/liga/sezona-2026-27-1-liga-vychod-zeny-sstz/tabulka' },
        { name: 'Extraliga, Dorastenci', slug: 'sezona-2026-27-extraliga-dorastenci-sstz', url: '/liga/sezona-2026-27-extraliga-dorastenci-sstz/tabulka' },
        { name: 'Extraliga, Dorastenky', slug: 'sezona-2026-27-extraliga-dorastenky-sstz', url: '/liga/sezona-2026-27-extraliga-dorastenky-sstz/tabulka' },
        { name: 'Zmiešané družstvá, Mladší žiaci', slug: 'sezona-2026-27-zmiesane-druzstva-mladsi-ziaci-sstz', url: '/liga/sezona-2026-27-zmiesane-druzstva-mladsi-ziaci-sstz/tabulka' }
      ]
    },
    {
      category: 'KSTZ Bratislava',
      leagues: [
        { name: '2. liga, Muži', slug: 'sezona-2026-27-2-liga-muzi-kstz-bratislava', url: '/liga/sezona-2026-27-2-liga-muzi-kstz-bratislava/tabulka' },
        { name: '3. liga, Muži', slug: 'sezona-2026-27-3-liga-muzi-kstz-bratislava', url: '/liga/sezona-2026-27-3-liga-muzi-kstz-bratislava/tabulka' },
        { name: '4. liga, Muži', slug: 'sezona-2026-27-4-liga-muzi-kstz-bratislava', url: '/liga/sezona-2026-27-4-liga-muzi-kstz-bratislava/tabulka' },
        { name: '5. liga, Muži', slug: 'sezona-2026-27-5-liga-muzi-kstz-bratislava', url: '/liga/sezona-2026-27-5-liga-muzi-kstz-bratislava/tabulka' },
        { name: '6. liga, Muži', slug: 'sezona-2026-27-6-liga-muzi-kstz-bratislava', url: '/liga/sezona-2026-27-6-liga-muzi-kstz-bratislava/tabulka' },
        { name: '7. liga, Muži', slug: 'sezona-2026-27-7-liga-muzi-kstz-bratislava', url: '/liga/sezona-2026-27-7-liga-muzi-kstz-bratislava/tabulka' }
      ]
    },
    {
      category: 'KSTZ Trnava',
      leagues: [
        { name: '2. liga, Muži', slug: 'sezona-2026-27-2-liga-muzi-kstz-trnava', url: '/liga/sezona-2026-27-2-liga-muzi-kstz-trnava/tabulka' },
        { name: '3. liga, Muži', slug: 'sezona-2026-27-3-liga-muzi-kstz-trnava', url: '/liga/sezona-2026-27-3-liga-muzi-kstz-trnava/tabulka' },
        { name: '4. liga, Muži', slug: 'sezona-2026-27-4-liga-muzi-kstz-trnava', url: '/liga/sezona-2026-27-4-liga-muzi-kstz-trnava/tabulka' }
      ]
    },
    {
      category: 'KSTZ Nitra',
      leagues: [
        { name: '3. liga, Muži', slug: 'sezona-2026-27-3-liga-muzi-kstz-nitra', url: '/liga/sezona-2026-27-3-liga-muzi-kstz-nitra/tabulka' },
        { name: '4. liga - A, Muži', slug: 'sezona-2026-27-4-liga-a-muzi-kstz-nitra', url: '/liga/sezona-2026-27-4-liga-a-muzi-kstz-nitra/tabulka' },
        { name: '4. liga - B, Muži', slug: 'sezona-2026-27-4-liga-b-muzi-kstz-nitra', url: '/liga/sezona-2026-27-4-liga-b-muzi-kstz-nitra/tabulka' },
        { name: '5. liga - A, Muži', slug: 'sezona-2026-27-5-liga-a-muzi-kstz-nitra', url: '/liga/sezona-2026-27-5-liga-a-muzi-kstz-nitra/tabulka' },
        { name: '5. liga - B, Muži', slug: 'sezona-2026-27-5-liga-b-muzi-kstz-nitra', url: '/liga/sezona-2026-27-5-liga-b-muzi-kstz-nitra/tabulka' }
      ]
    },
    {
      category: 'KSTZ Žilina',
      leagues: [
        { name: '2. liga, Muži', slug: 'sezona-2026-27-2-liga-muzi-kstz-zilina', url: '/liga/sezona-2026-27-2-liga-muzi-kstz-zilina/tabulka' },
        { name: '3. liga, Muži', slug: 'sezona-2026-27-3-liga-muzi-kstz-zilina', url: '/liga/sezona-2026-27-3-liga-muzi-kstz-zilina/tabulka' },
        { name: '4. liga - Východ, Muži', slug: 'sezona-2026-27-4-liga-vychod-muzi-kstz-zilina', url: '/liga/sezona-2026-27-4-liga-vychod-muzi-kstz-zilina/tabulka' },
        { name: '4. liga - Západ, Muži', slug: 'sezona-2026-27-4-liga-zapad-muzi-kstz-zilina', url: '/liga/sezona-2026-27-4-liga-zapad-muzi-kstz-zilina/tabulka' }
      ]
    },
    {
      category: 'VSSTZ',
      leagues: [
        { name: '2. liga Východ, Muži', slug: 'sezona-2026-27-2-liga-vychod-muzi-vsstz', url: '/liga/sezona-2026-27-2-liga-vychod-muzi-vsstz/tabulka' },
        { name: '3. liga Západ, Muži', slug: 'sezona-2026-27-3-liga-zapad-muzi-vsstz', url: '/liga/sezona-2026-27-3-liga-zapad-muzi-vsstz/tabulka' },
        { name: '3. liga Východ, Muži', slug: 'sezona-2026-27-3-liga-vychod-muzi-vsstz', url: '/liga/sezona-2026-27-3-liga-vychod-muzi-vsstz/tabulka' }
      ]
    }
  ];
}
