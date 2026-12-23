import { sstzGuard } from './sstzRequestGuard.js';
import * as http from 'node:http';

if (typeof http.setGlobalProxyFromEnv === 'function') http.setGlobalProxyFromEnv();

const PORTAL = 'https://www.sstz.sk';
const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept-Language': 'sk-SK,sk;q=0.9,en-US;q=0.7,en;q=0.6',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

export function decodeHtmlEntities(value = '') {
  return String(value)
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&#8217;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

export function htmlToText(value = '') {
  return decodeHtmlEntities(
    String(value)
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/[\u00a0\s]+/g, ' ')
    .trim();
}

function norm(value = '') {
  return htmlToText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parsePosition(raw) {
  const text = htmlToText(raw);
  const m = text.match(/(?:^|\s)(?:poradie\s*[:.-]?\s*|poz[ií]cia\s*[:.-]?\s*|miesto\s*[:.-]?\s*|#\s*)?(\d{1,5})(?:\.|\. miesto|\. poradie)?(?:\s|$|[,.])?/i);
  // Only accept a clean standalone integer, never a year or composite string.
  const exact = text.match(/^(?:#\s*)?(\d{1,5})(?:\.)?(?:\s*(?:\.?\s*(?:miesto|poradie|pozícia)))?$/i);
  if (exact) {
    const n = Number(exact[1]);
    return n >= 1 && n <= 99999 ? n : null;
  }
  if (m && new RegExp(`^(?:poradie|poz[ií]cia|miesto|#)\\s*[:.-]?\\s*\\d+`, 'i').test(text.trim())) {
    const n = Number(m[1]);
    return n >= 1 && n <= 99999 ? n : null;
  }
  return null;
}

function parsePoints(raw) {
  const text = htmlToText(raw).replace(/\u00a0/g, ' ').trim();
  // Slovak thousands separator is a space ("1 245 bodov"), decimal comma possible.
  const m = text.match(/^(?:body\s*[:.-]?\s*|počet bodov\s*[:.-]?\s*)?(\d{1,3}(?:[ ]?\d{3})*(?:,\d+)?|\d+)(?:\s*(?:b\.?|bod(?:y|ov)?))?\s*\.?$/i);
  if (!m) return null;
  const n = Number(m[1].replace(/ /g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? n : null;
}

/** Parses only a complete, valid official birth date; a year alone is not enough for an exact age. */
function parseOfficialBirthDate(value) {
  const text = htmlToText(value).trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const sk = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!iso && !sk) return null;
  const year = Number(iso ? iso[1] : sk[3]);
  const month = Number(iso ? iso[2] : sk[2]);
  const day = Number(iso ? iso[3] : sk[1]);
  if (year < 1000 || year > 9999) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function extractKeyValuePairs(html) {
  const pairs = [];
  // Pattern 1: <p><span>Label:</span> value</p>
  for (const m of html.matchAll(/<p\b[^>]*>\s*<span\b[^>]*>([^<]{1,80}):?\s*<\/span>([\s\S]*?)<\/p>/gi)) {
    pairs.push({ label: norm(m[1]).replace(/:$/, ''), rawLabel: htmlToText(m[1]).replace(/:$/, ''), value: htmlToText(m[2]) });
  }
  // Pattern 2: <p>Label</p><p>Value</p>
  for (const m of html.matchAll(/<p\b[^>]*>([^<:]{1,80}):?<\/p>\s*<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    pairs.push({ label: norm(m[1]).replace(/:$/, ''), rawLabel: htmlToText(m[1]), value: htmlToText(m[2]) });
  }
  // Pattern 3: <div ...>Label <span class="...g3__value...">Value</span></div> or dt/dd
  for (const m of html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)) {
    pairs.push({ label: norm(m[1]).replace(/:$/, ''), rawLabel: htmlToText(m[1]), value: htmlToText(m[2]) });
  }
  for (const m of html.matchAll(/<div\b[^>]*>([^<>]{2,60})\s*<span\b[^>]*class=["'][^"']*\bg3__value\b[^"']*["'][^>]*>([\s\S]*?)<\/span>\s*<\/div>/gi)) {
    pairs.push({ label: norm(m[1]).replace(/:$/, ''), rawLabel: htmlToText(m[1]), value: htmlToText(m[2]) });
  }
  return pairs;
}

function isPosLabel(label) {
  return /poradie|pozicia|^miesto|^p\. c\./.test(label);
}

function isPtsLabel(label) {
  return /^body\b|^pocet bodov|^body celkom|^celkom bodov|^sucet bodov|^reb\.? body/.test(label);
}

function itemsFromLabelValues(heading, pairs) {
  let position = null;
  let points = null;
  let categoryOverride = null;
  for (const { label, value } of pairs) {
    if (position === null && isPosLabel(label)) position = parsePosition(value);
    if (points === null && isPtsLabel(label)) points = parsePoints(value);
    if (label === 'rebricek' || label === 'nazov rebricky' || label === 'kategoria') {
      if (htmlToText(value)) categoryOverride = htmlToText(value);
    }
  }
  const category = categoryOverride || heading;
  return position !== null || points !== null
    ? [{ category, position, points, details: collectDetails(pairs) }]
    : [];
}

function collectDetails(pairs) {
  const details = {};
  for (const { rawLabel, value } of pairs) {
    if (!rawLabel || !value || rawLabel.length > 40 || value.length > 120) continue;
    if (isPosLabel(norm(rawLabel)) || isPtsLabel(norm(rawLabel))) continue;
    details[rawLabel] = value;
    if (Object.keys(details).length >= 6) break;
  }
  return details;
}

function parseTables(html, sectionHeadings) {
  const out = [];
  const tables = [...html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)];
  for (const t of tables) {
    const tableHtml = t[0];
    // Find nearest preceding heading (if a section is relevant).
    const before = html.slice(Math.max(0, t.index - 2500), t.index);
    const heads = [...before.matchAll(/<h([1-5])\b[^>]*>([\s\S]*?)<\/h\1>/gi)];
    const nearestHead = heads.length ? htmlToText(heads[heads.length - 1][2]) : '';
    const headRows = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    if (!headRows.length) continue;
    const cellsOf = (rowHtml) =>
      [...rowHtml.matchAll(/<(t[hd])\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => htmlToText(c[2]));
    const header = cellsOf(headRows[0][1]).map((h) => norm(h));
    const hasHeaderSignals = header.some((h) => /poradie|pozicia|miesto|bod|rebric/.test(h));
    const nearbyRebric = sectionHeadings.some((sh, idx) => {
      const next = sectionHeadings[idx + 1];
      return t.index > sh.start && (!next || t.index < next.start);
    });
    const inRankingSection = /rebric|rebr[ií]ček/i.test(norm(nearestHead));
    if (!hasHeaderSignals && !(nearbyRebric || inRankingSection)) continue;
    if (!hasHeaderSignals && !inRankingSection) continue;

    const catIdx = header.findIndex((h) => /rebric|kategoria|sutaz/.test(h));
    const posIdx = header.findIndex((h) => /poradie|pozicia|miesto|^#$/.test(h));
    const ptsIdx = header.findIndex((h) => /bod/.test(h) && !/bez bod/.test(h));

    for (let r = 1; r < headRows.length; r++) {
      const row = cellsOf(headRows[r][1]);
      if (row.length < 2) continue;
      // Skip rows that look like match scores instead of player rankings.
      if (posIdx === -1 && ptsIdx === -1) continue;
      const category = catIdx >= 0 ? row[catIdx] : '';
      const position = posIdx >= 0 ? parsePosition(row[posIdx]) : null;
      const points = ptsIdx >= 0 ? parsePoints(row[ptsIdx]) : null;
      if (position === null && points === null) continue;
      const label = category || (inRankingSection || nearbyRebric ? nearestHead : '');
      if (!label) continue;
      out.push({ category: label, position, points, details: {} });
    }
  }
  return out;
}

/**
 * Parses official ranking items from www.sstz.sk/hraci/{id}/rebricky.
 * Never invents points or positions: an item appears only when position or
 * points is explicitly present on the page.
 */
export function parseOfficialRankingsHtml(html, playerId = '') {
  const raw = String(html || '');
  const clean = raw.replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ');

  // Player identity from <title> ("Meno Priezvisko | SSTZ") like sstzTournaments.js.
  const titleHtml = clean.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
  const titleName = htmlToText(titleHtml).replace(/\s*\|\s*SSTZ\s*$/i, '').trim();
  const name =
    titleName && !/^(sstz|hr[aá]či)$/i.test(titleName) && !/rebr[ií]čky$/i.test(titleName)
      ? titleName
      : (() => {
          const h1 = [...clean.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
            .map((m) => htmlToText(m[1]))
            .find((t) => t && !/rebr[ií]čk/i.test(t));
          return h1 || '';
        })();

  // Birth year / club hints when present in the page's info block.
  const globalPairs = extractKeyValuePairs(clean);
  const by = globalPairs.find((p) => p.label === 'rok narodenia');
  const birthDatePair = globalPairs.find(
    (p) => p.label === 'datum narodenia' || p.label === 'dat narodenia',
  );
  const birthDate = birthDatePair ? parseOfficialBirthDate(birthDatePair.value) : null;
  const clubPair = globalPairs.find((p) => p.label === 'aktualny klub' || p.label === 'klub');
  const birthYear = birthDate
    ? Number(birthDate.slice(0, 4))
    : by && /^\d{4}$/.test(by.value)
      ? Number(by.value)
      : null;
  const clubName = clubPair ? clubPair.value : undefined;

  const found = [];

  // 1. Tables anywhere on the page.
  const allHeadings = [...clean.matchAll(/<h([1-5])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({
    text: htmlToText(m[2]),
    level: Number(m[1]),
    start: m.index,
    end: m.index + m[0].length,
  }));
  const sectionHeadings = allHeadings.filter((h) => /rebr[ií]ček/i.test(h.text));
  found.push(...parseTables(clean, sectionHeadings));

  // 2. Section blocks under headings mentioning Rebríček (e.g. "Slovenský rebríček - Muži").
  for (let i = 0; i < allHeadings.length; i++) {
    const h = allHeadings[i];
    if (!/rebr[ií]ček/i.test(h.text)) continue;
    // Skip bare container headings like "Rebríčky" – only named specific categories.
    const bareHeader = /^(rebr[ií]čky|rebr[ií]ček|moje rebr[ií]čky|preh[ľl]ad rebr[ií]čkov)$/i.test(h.text.trim());
    const nextSameOrHigher = allHeadings.slice(i + 1).find((n) => n.level <= h.level);
    const chunkEnd = nextSameOrHigher?.start ?? clean.length;
    const chunk = clean.slice(h.end, chunkEnd);

    if (!bareHeader) {
      found.push(...itemsFromLabelValues(h.text, extractKeyValuePairs(chunk)));
      // Also match card rows inside the section: e.g. mb-3 border-bottom blocks with g3__value.
      found.push(...itemsFromCardRows(h.text, chunk));
    } else {
      // Bare "Rebríčky" wrapper – labelled values before the first sub-heading belong
      // to the general ranking list; child headings below are parsed by their own pass.
      const nextHeading = allHeadings[i + 1]?.start ?? clean.length;
      const immediate = clean.slice(h.end, nextHeading);
      found.push(...itemsFromLabelValues('Slovenský rebríček', extractKeyValuePairs(immediate)));
    }
  }

  // 3. Standalone info-card blocks with category label inside (SSTZ card-header style).
  found.push(...itemsFromCardHeaders(clean));

  // Deduplicate by normalized category; merge non-null fields from duplicates.
  const merged = new Map();
  for (const item of found) {
    if (!item.category) continue;
    const key = norm(item.category);
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, {
        category: item.category.trim(),
        position: item.position,
        points: item.points,
        details: item.details || {},
      });
    } else {
      if (prev.position === null && item.position !== null) prev.position = item.position;
      if (prev.points === null && item.points !== null) prev.points = item.points;
      prev.details = { ...item.details, ...prev.details };
    }
  }

  const rankings = [...merged.values()]
    .filter((r) => r.position !== null || r.points !== null)
    .sort((a, b) => a.category.localeCompare(b.category, 'sk'));

  return {
    id: String(playerId || ''),
    name: name || 'Hráč SSTZ',
    ...(clubName ? { clubName } : {}),
    birthYear,
    ...(birthDate ? { birthDate } : {}),
    rankings,
  };
}

function itemsFromCardRows(heading, chunk) {
  const out = [];
  const cards = chunk.split(/<div\b(?=[^>]*class=["'][^"']*\bmb-3\s+border-bottom\b[^"']*["'])[^>]*>/i).slice(1);
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i].slice(0, 4000);
    const pairs = extractKeyValuePairs(card);
    if (pairs.length) {
      const posItem = itemsFromLabelValues(heading, pairs)[0];
      if (posItem) out.push({ ...posItem, category: itemCategoryInCard(card) || heading });
    }
  }
  return out;
}

function itemCategoryInCard(card) {
  const m = card.match(/class=["'][^"']*\bgridc__c1\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
  return m ? htmlToText(m[1]).slice(0, 100) : '';
}

function itemsFromCardHeaders(clean) {
  const out = [];
  const cards = clean.split(/<div\b(?=[^>]*class=["'][^"']*\bcard-header\b[^"']*["'])[^>]*>/i).slice(1);
  for (let i = 0; i < cards.length; i++) {
    const slice = cards[i].slice(0, 4500);
    const h = slice.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1];
    const label = h ? htmlToText(h) : '';
    if (!label || !/rebric/i.test(norm(label))) continue;
    const rest = slice.replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/i, '');
    const items = itemsFromLabelValues(label, extractKeyValuePairs(rest));
    out.push(...items);
  }
  return out;
}

/**
 * Downloads the official player rankings page from www.sstz.sk (fixed origin,
 * numeric ID only, redirect:error). Accepts an injected reader for tests.
 */
export async function getOfficialPlayerRankings(playerId, { readSource } = {}) {
  const id = String(playerId || '').trim();
  if (!/^\d{1,10}$/.test(id)) {
    const error = new Error('Neplatné registračné ID hráča SSTZ.');
    error.status = 400;
    throw error;
  }
  const rankingsUrl = `${PORTAL}/hraci/${id}/rebricky`;
  const profileUrl = `${PORTAL}/hraci/${id}`;

  const read =
    readSource ||
    (async (url) => {
      const response = await sstzGuard.fetch(url, {
        headers: DEFAULT_HEADERS,
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        const error = new Error(
          response.status === 404
            ? 'Hráč na sstz.sk neexistuje.'
            : `SSTZ neodpovedá (HTTP ${response.status}).`,
        );
        error.status = response.status;
        throw error;
      }
      return response.text();
    });

  const html = await read(rankingsUrl);
  if (typeof html !== 'string' || html.length < 50) {
    const error = new Error('sstz.sk vrátilo prázdnú stránku rebríčkov.');
    error.status = 502;
    throw error;
  }
  const parsed = parseOfficialRankingsHtml(html, id);
  const looksLikeRankings = /rebr[ií]ček/i.test(htmlToText(html)) || /rebric/i.test(html);
  if (!looksLikeRankings && parsed.rankings.length === 0) {
    const error = new Error('SSTZ nevrátilo stránku rebríčkov hráča (možno je profil neaktívny).');
    error.status = 502;
    throw error;
  }
  return {
    ...parsed,
    rankingsUrl,
    profileUrl,
    checkedAt: new Date().toISOString(),
    source: PORTAL,
  };
}
