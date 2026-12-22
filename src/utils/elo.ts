import type { EloSettings } from '../types/hub';
import { addDaysIso, localTodayIso, type PlayedSingles } from './performance.ts';

export const ELO_SCOPE_LABELS: Record<EloSettings['scope'], string> = {
  all: 'Všetky dvojhry',
  sstz: 'Všetky oficiálne zápasy SSTZ',
  league: 'Ligy SSTZ',
  tournaments: 'Turnaje SSTZ',
  manual: 'Vlastné zapísané zápasy',
};

export interface EloMatchEntry {
  id: string;
  date: string;
  opponentName: string;
  opponentKey: string;
  result: 'WIN' | 'LOSS';
  score: string;
  competition: string;
  source: PlayedSingles['source'];
  isSstz: boolean;
  isWalkover: boolean;
  before: number;
  after: number;
  delta: number;
  expectedChance: number; // 0..1 probability for player before the match
  opponentBefore: number;
  opponentAfter: number;
}

export interface EloOpponentRow {
  key: string;
  name: string;
  rating: number;
  games: number;
  wins: number; // player's wins against this opponent
  losses: number; // player's losses against this opponent
  winRate: number;
  lastDate: string;
}

export interface EloResult {
  current: number;
  initial: number;
  peak: number;
  low: number;
  games: number;
  wins: number;
  losses: number;
  winRate: number | null;
  lastMatchDate: string | null;
  history: EloMatchEntry[];
  opponents: EloOpponentRow[];
}

export function filterEloMatches(played: PlayedSingles[], settings: EloSettings): PlayedSingles[] {
  return played.filter((p) => {
    if (p.isWalkover && !settings.includeWalkovers) return false;
    switch (settings.scope) {
      case 'sstz':
        return p.isSstz;
      case 'league':
        return p.source === 'SSTZ';
      case 'tournaments':
        return p.source === 'SSTZ_TOURNAMENT';
      case 'manual':
        return !p.isSstz;
      default:
        return true;
    }
  });
}

export function expectedWinProbability(playerElo: number, opponentElo: number): number {
  return 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
}

/**
 * Orientačné hodnotenie ELO SpinTrack – nie oficiálny rebríček SSTZ.
 * Chronologický výpočet cez všetky započítané dvojhry; súperov rating sa mení zrkadlovo.
 */
export function computeElo(played: PlayedSingles[], settings: EloSettings): EloResult {
  const initial = clampRound(settings.initialElo, 100, 4000, 1200);
  const opponentDefault = clampRound(settings.opponentInitialElo, 100, 4000, 1200);
  const k = clampNumber(settings.kFactor, 4, 128, 32);
  const filtered = [...filterEloMatches(played, settings)].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  const opponentRatings = new Map<string, number>();
  const opponents = new Map<string, EloOpponentRow>();
  const history: EloMatchEntry[] = [];
  let current = initial;
  let peak = initial;
  let low = initial;

  for (const p of filtered) {
    const seed =
      settings.opponentSeeds && Number.isFinite(settings.opponentSeeds[p.opponentKey])
        ? settings.opponentSeeds[p.opponentKey]
        : opponentDefault;
    const opponentBefore = opponentRatings.has(p.opponentKey)
      ? opponentRatings.get(p.opponentKey)!
      : seed;
    const before = current;
    const expected = expectedWinProbability(before, opponentBefore);
    const score = p.result === 'WIN' ? 1 : 0;
    const change = k * (score - expected);
    // Store integer ratings so displayed values and per-match deltas match exactly.
    current = Math.max(100, Math.round(before + change));
    const opponentAfter = Math.round(opponentBefore - change);
    opponentRatings.set(p.opponentKey, opponentAfter);
    peak = Math.max(peak, current);
    low = Math.min(low, current);
    history.push({
      id: p.id,
      date: p.date,
      opponentName: p.opponentName,
      opponentKey: p.opponentKey,
      result: p.result,
      score: p.score,
      competition: p.competition,
      source: p.source,
      isSstz: p.isSstz,
      isWalkover: p.isWalkover,
      before,
      after: current,
      delta: current - before,
      expectedChance: expected,
      opponentBefore: Math.round(opponentBefore),
      opponentAfter: Math.round(opponentAfter),
    });
    const row = opponents.get(p.opponentKey) || {
      key: p.opponentKey,
      name: p.opponentName,
      rating: Math.round(opponentAfter),
      games: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      lastDate: p.date,
    };
    row.name = p.opponentName;
    row.games++;
    if (p.result === 'WIN') row.wins++;
    else row.losses++;
    row.winRate = Math.round((100 * row.wins) / row.games);
    row.lastDate = p.date;
    row.rating = Math.round(opponentAfter);
    opponents.set(p.opponentKey, row);
  }

  const wins = filtered.filter((p) => p.result === 'WIN').length;
  return {
    current: Math.round(current),
    initial,
    peak: Math.round(peak),
    low: Math.round(low),
    games: filtered.length,
    wins,
    losses: filtered.length - wins,
    winRate: filtered.length ? Math.round((100 * wins) / filtered.length) : null,
    lastMatchDate: filtered.length ? filtered[filtered.length - 1].date : null,
    history,
    opponents: [...opponents.values()].sort(
      (a, b) => b.games - a.games || b.rating - a.rating || a.name.localeCompare(b.name, 'sk'),
    ),
  };
}

/** Sum of rating deltas in [from, to] – exact because personal ELO changes are additive along time. */
export function eloDeltaBetween(
  history: EloMatchEntry[],
  from: string,
  to: string,
  todayIso: string = localTodayIso(),
): number {
  const cap = to > todayIso ? todayIso : to;
  return history.reduce(
    (sum, item) => (item.date >= from && item.date <= cap ? sum + item.delta : sum),
    0,
  );
}

export function eloHistoryInWindow(
  history: EloMatchEntry[],
  from: string,
  to: string,
  todayIso: string = localTodayIso(),
): EloMatchEntry[] {
  const cap = to > todayIso ? todayIso : to;
  return history.filter((item) => item.date >= from && item.date <= cap);
}

export function defaultThirtyDayRange(now: Date = new Date()): { from: string; to: string } {
  const to = localTodayIso(now);
  return { from: addDaysIso(to, -29), to };
}

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function clampRound(value: number, min: number, max: number, fallback: number): number {
  return Math.round(clampNumber(value, min, max, fallback));
}
