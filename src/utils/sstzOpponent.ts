import type { PlayerSstzRankingsData } from '../types/hub';
import {
  pairSstzPlayers,
  sstzNameKey,
  type SstzPlayerChoice,
} from './sstzAccountImport.ts';

export type OpponentMatchFilter = 'all' | 'singles' | 'doubles';
export type OpponentMatchKind = Exclude<OpponentMatchFilter, 'all'>;
export type OpponentMatchSource = 'league' | 'tournament';

export interface SstzOpponentMatch {
  id: string;
  date: string;
  dateKey: string;
  kind: OpponentMatchKind;
  source: OpponentMatchSource;
  result: 'WIN' | 'LOSS';
  score: string;
  opponent: string;
  competition: string;
  season?: string;
  round?: string;
  partner?: string;
  isWalkover?: boolean;
}

export interface SstzOpponentData {
  choice: SstzPlayerChoice;
  rankings: PlayerSstzRankingsData | null;
  league: any | null;
  tournaments: any | null;
  matches: SstzOpponentMatch[];
  warnings: string[];
}

export type ReadSstz = (url: string) => Promise<any>;

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const validPlayer = (player: any) =>
  player && /^\d+$/.test(String(player.id)) && typeof player.name === 'string' && player.name.trim();

const samePlayerName = (a: unknown, b: unknown) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  Boolean(a.trim() && b.trim()) &&
  sstzNameKey(a) === sstzNameKey(b);

/** Converts the date formats published by the two SSTZ sources to a sortable ISO date. */
export function normalizeSstzDate(value: unknown): string {
  const text = String(value ?? '').trim();
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\D|$)/);
  if (match) {
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  }
  match = text.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
  if (match) {
    return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  }
  return '';
}

function opponentLabel(match: any, kind: OpponentMatchKind): string {
  if (kind === 'singles') return String(match.opponentName || '').trim();
  return String(
    match.opponentPair ||
      (Array.isArray(match.opponents)
        ? match.opponents.map((player: any) => player?.name).filter(Boolean).join(' & ')
        : match.opponentName || ''),
  ).trim();
}

function toMatch(
  match: any,
  kind: OpponentMatchKind,
  source: OpponentMatchSource,
  index: number,
): SstzOpponentMatch | null {
  if (!match || !['WIN', 'LOSS'].includes(match.result) || !String(match.score || '').trim()) {
    return null;
  }
  const opponent = opponentLabel(match, kind);
  const date = String(match.date || '').trim();
  if (!opponent || !date) return null;
  const id = String(match.id || `${source}-${kind}-${index}`);
  const competition =
    source === 'league'
      ? String(match.leagueName || match.competition || 'SSTZ liga').trim()
      : String(match.tournamentName || match.competition || 'SSTZ turnaj').trim();
  return {
    id: `${source}-${kind}-${id}`,
    date,
    dateKey: normalizeSstzDate(date) || '0000-00-00',
    kind,
    source,
    result: match.result,
    score: String(match.score).trim(),
    opponent,
    competition,
    ...(match.season ? { season: String(match.season) } : {}),
    ...(match.round ? { round: String(match.round) } : {}),
    ...(kind === 'doubles' && match.partnerName ? { partner: String(match.partnerName) } : {}),
    ...(match.isWalkover ? { isWalkover: true } : {}),
  };
}

/** Normalizes only real match rows returned by SSTZ; malformed rows are never displayed as results. */
export function collectOpponentMatches(league: any, tournaments: any): SstzOpponentMatch[] {
  const matches: SstzOpponentMatch[] = [];
  const add = (rows: any, kind: OpponentMatchKind, source: OpponentMatchSource) => {
    if (!Array.isArray(rows)) return;
    rows.forEach((row, index) => {
      const match = toMatch(row, kind, source, index);
      if (match) matches.push(match);
    });
  };
  add(league?.matches, 'singles', 'league');
  add(league?.doublesMatches, 'doubles', 'league');
  add(tournaments?.matches, 'singles', 'tournament');
  add(tournaments?.doublesMatches, 'doubles', 'tournament');
  return matches;
}

export function filterOpponentMatches(
  matches: SstzOpponentMatch[],
  filter: OpponentMatchFilter,
): SstzOpponentMatch[] {
  return [...matches]
    .filter((match) => filter === 'all' || match.kind === filter)
    .sort(
      (a, b) =>
        b.dateKey.localeCompare(a.dateKey) ||
        b.date.localeCompare(a.date) ||
        a.id.localeCompare(b.id),
    );
}

export function summarizeOpponentMatches(matches: SstzOpponentMatch[]): {
  played: number;
  won: number;
  lost: number;
  winRate: number | null;
} {
  const won = matches.filter((match) => match.result === 'WIN').length;
  const played = matches.length;
  return {
    played,
    won,
    lost: played - won,
    winRate: played ? Math.round((100 * won) / played) : null,
  };
}

/** Uses the published league totals when available, rather than recalculating them from a partial list. */
export function leagueStatsForKind(
  league: any,
  kind: OpponentMatchKind,
): { played: number; won: number; lost: number; winRate: number | null } | null {
  const stats = kind === 'singles' ? league?.singlesStats : league?.doublesStats;
  if (!stats) return null;
  const numberValue = (value: unknown) =>
    value == null || (typeof value === 'string' && !value.trim()) ? NaN : Number(value);
  const played = numberValue(stats.played);
  const won = numberValue(stats.won);
  if (
    !Number.isInteger(played) ||
    !Number.isInteger(won) ||
    played < 0 ||
    won < 0 ||
    won > played
  ) return null;
  const publishedLost = numberValue(stats.lost);
  const lost = Number.isInteger(publishedLost) && publishedLost >= 0 && won + publishedLost === played
    ? publishedLost
    : played - won;
  const publishedWinRate = numberValue(stats.winRate);
  const winRate = played === 0
    ? null
    : Number.isFinite(publishedWinRate) && publishedWinRate >= 0 && publishedWinRate <= 100
      ? publishedWinRate
      : Math.round((100 * won) / played);
  return { played, won, lost, winRate };
}

/**
 * Returns an exact age only when SSTZ publishes a complete birth date.
 * A birth year alone is deliberately not enough: the birthday may not have happened yet.
 */
export function exactAgeFromBirthDate(value: unknown, now: Date = new Date()): number | null {
  const text = String(value ?? '').trim();
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let year: number;
  let month: number;
  let day: number;
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    match = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!match || Number.isNaN(now.getTime())) return null;
    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
  }
  if (Number.isNaN(now.getTime())) return null;

  const birth = new Date(Date.UTC(year, month - 1, day));
  if (
    birth.getUTCFullYear() !== year ||
    birth.getUTCMonth() !== month - 1 ||
    birth.getUTCDate() !== day
  ) return null;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let age = today.getFullYear() - year;
  const beforeBirthday =
    today.getMonth() < month - 1 ||
    (today.getMonth() === month - 1 && today.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

/** Searches both official sources and pairs only unambiguous full-name matches. */
export async function searchSstzOpponentChoices(
  query: string,
  read: ReadSstz,
): Promise<{ choices: SstzPlayerChoice[]; warnings: string[] }> {
  const clean = query.trim().replace(/\s+/g, ' ');
  if (clean.length < 2) throw new Error('Zadaj aspoň 2 písmená mena súpera.');
  const q = encodeURIComponent(clean);
  const readPlayers = async (url: string) => {
    const body = await read(url);
    if (body?.error) throw new Error(String(body.error));
    if (!body || !Array.isArray(body.players)) throw new Error('SSTZ vrátilo neplatný zoznam hráčov.');
    return body.players.filter(validPlayer).map((player: any) => ({
      ...player,
      id: String(player.id),
      name: player.name.trim(),
    }));
  };
  const [registryResult, leagueResult] = await Promise.allSettled([
    readPlayers(`/api/sstz/tournaments/search?q=${q}`),
    readPlayers(`/api/sstz/search?q=${q}`),
  ]);
  const warnings: string[] = [];
  const registry = registryResult.status === 'fulfilled' ? registryResult.value : [];
  const league = leagueResult.status === 'fulfilled' ? leagueResult.value : [];
  if (registryResult.status === 'rejected') {
    warnings.push(`Register SSTZ sa nepodarilo načítať: ${errorText(registryResult.reason, 'neznáma chyba')}`);
  }
  if (leagueResult.status === 'rejected') {
    warnings.push(`Ligové vyhľadávanie sa nepodarilo načítať: ${errorText(leagueResult.reason, 'neznáma chyba')}`);
  }
  if (registryResult.status === 'rejected' && leagueResult.status === 'rejected') {
    throw new Error(warnings.join(' '));
  }
  return { choices: pairSstzPlayers(registry, league), warnings };
}

/**
 * Loads each available source independently. A failed rankings or league request must not hide
 * other authentic data, and a response for a different player is rejected instead of displayed.
 */
export async function loadSstzOpponentData(
  choice: SstzPlayerChoice,
  read: ReadSstz,
): Promise<SstzOpponentData> {
  choice = {
    ...choice,
    registryId: choice.registryId == null || choice.registryId === ''
      ? undefined
      : String(choice.registryId),
    leagueId: choice.leagueId == null || choice.leagueId === ''
      ? undefined
      : String(choice.leagueId),
  };
  if (!choice.registryId && !choice.leagueId) {
    throw new Error('Vyber hráča z výsledkov vyhľadávania SSTZ.');
  }
  if ([choice.registryId, choice.leagueId].some((id) => id !== undefined && !/^\d+$/.test(id))) {
    throw new Error('SSTZ ID musí byť číselné.');
  }
  const warnings: string[] = [];
  const requests = [
    choice.registryId
      ? read(`/api/sstz/player/${choice.registryId}/rankings`)
      : Promise.resolve(null),
    choice.leagueId
      ? read(`/api/sstz/player/${choice.leagueId}?allSeasons=true`)
      : Promise.resolve(null),
    choice.registryId
      ? read(`/api/sstz/tournaments/player/${choice.registryId}`)
      : Promise.resolve(null),
  ];
  const [rankingsResult, leagueResult, tournamentsResult] = await Promise.allSettled(requests);

  let rankings: PlayerSstzRankingsData | null = null;
  if (choice.registryId) {
    if (rankingsResult.status === 'fulfilled') {
      const value = rankingsResult.value;
      if (
        value &&
        String(value.id) === choice.registryId &&
        Array.isArray(value.rankings) &&
        samePlayerName(value.name, choice.name)
      ) {
        rankings = value as PlayerSstzRankingsData;
      } else {
        warnings.push('Oficiálny rebríček nepatrí vybranému hráčovi alebo má neplatný formát.');
      }
    } else {
      warnings.push(`Oficiálne rebríčky sa nepodarilo načítať: ${errorText(rankingsResult.reason, 'neznáma chyba')}`);
    }
  }

  let league: any = null;
  if (choice.leagueId) {
    if (leagueResult.status === 'fulfilled') {
      const value = leagueResult.value;
      if (
        value &&
        String(value.id) === choice.leagueId &&
        samePlayerName(value.name, choice.name) &&
        Array.isArray(value.matches) &&
        Array.isArray(value.doublesMatches)
      ) {
        league = value;
        if (value.isAllSeasons === false) {
          warnings.push('Ligový profil obsahuje iba aktuálnu sezónu, nie celú históriu.');
        }
      } else {
        warnings.push('Ligový profil nepatrí vybranému hráčovi alebo je neúplný.');
      }
    } else {
      warnings.push(`Ligové úspešnosti a zápasy sa nepodarilo načítať: ${errorText(leagueResult.reason, 'neznáma chyba')}`);
    }
  }

  let tournaments: any = null;
  if (choice.registryId) {
    if (tournamentsResult.status === 'fulfilled') {
      const value = tournamentsResult.value;
      if (
        value &&
        value.complete === true &&
        String(value.id) === choice.registryId &&
        samePlayerName(value.name, choice.name) &&
        Array.isArray(value.matches) &&
        Array.isArray(value.doublesMatches)
      ) {
        tournaments = value;
      } else {
        warnings.push('Turnajový profil nepatrí vybranému hráčovi alebo je neúplný.');
      }
    } else {
      warnings.push(`Turnajové zápasy sa nepodarilo načítať: ${errorText(tournamentsResult.reason, 'neznáma chyba')}`);
    }
  }

  return {
    choice,
    rankings,
    league,
    tournaments,
    matches: collectOpponentMatches(league, tournaments),
    warnings,
  };
}
