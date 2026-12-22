import type {
  ActivityRecord,
  DoublesMatchRecord,
  MatchRecord,
  SetDetail,
} from '../types';
import { normalizeDiaryDate } from './diary.ts';
import { mergeCandidates } from './matchMerge.ts';

export function localTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysInclusive(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || to < from) return 0;
  return Math.round((end - start) / 86_400_000) + 1;
}

/** Same calendar ordering for "Očovan Matúš" (SSTZ) and "Matúš Očovan" (manual entry). */
export function personNameKey(name: string): string {
  const parts = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .sort();
  return parts.join(' ') || 'neznamy super';
}

export function monthBounds(ym: string): { from: string; to: string } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(ym || '');
  const now = new Date();
  const y = match ? Number(match[1]) : now.getFullYear();
  const m = match ? Number(match[2]) : now.getMonth() + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const prefix = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
  return { from: `${prefix}-01`, to: `${prefix}-${String(last).padStart(2, '0')}` };
}

export function shiftMonth(ym: string, delta: number): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(ym || '');
  const base = new Date(Date.UTC(match ? Number(match[1]) : 2026, (match ? Number(match[2]) : 1) - 1 + delta, 1));
  return base.toISOString().slice(0, 7);
}

export function currentSeasonLabel(now: Date = new Date()): string {
  const today = localTodayIso(now);
  const y = Number(today.slice(0, 4));
  const startYear = Number(today.slice(5, 7)) >= 7 ? y : y - 1;
  return seasonLabel(startYear);
}

export function seasonLabel(startYear: number): string {
  return `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;
}

/** SSTZ season convention in this app (seasonFromDate in server/sstzTournaments.js): July – June. */
export function seasonBounds(label: string): { from: string; to: string } {
  const m = String(label || '').match(/(\d{4})/);
  const year = m ? Number(m[1]) : Number(currentSeasonLabel().slice(0, 4));
  return { from: `${year}-07-01`, to: `${year + 1}-06-30` };
}

export function seasonChoices(played: { date: string }[], now: Date = new Date()): string[] {
  const years = new Set<number>([Number(currentSeasonLabel(now).slice(0, 4))]);
  for (const item of played) {
    if (!item.date || item.date.length < 7) continue;
    const y = Number(item.date.slice(0, 4));
    const month = Number(item.date.slice(5, 7));
    if (y > 1990 && month) years.add(month >= 7 ? y : y - 1);
  }
  return [...years].sort((a, b) => b - a).map(seasonLabel);
}

export function isTeamLevelMatch(m: Pick<MatchRecord, 'isTeamResult' | 'matchType' | 'opponentName'>): boolean {
  return Boolean(
    m.isTeamResult ||
      m.matchType === 'doubles' ||
      /\(\s*Tímový zápas\s*\)/i.test(m.opponentName || ''),
  );
}

export interface SetStats {
  setsWon: number;
  setsLost: number;
  pointsWon: number;
  pointsLost: number;
  hasSetDetails: boolean;
}

export function setStatsFromMatch(m: {
  setDetails?: SetDetail[];
  sets?: string[];
}): SetStats {
  const out: SetStats = {
    setsWon: 0,
    setsLost: 0,
    pointsWon: 0,
    pointsLost: 0,
    hasSetDetails: false,
  };
  if (Array.isArray(m.setDetails) && m.setDetails.length) {
    let counted = 0;
    for (const s of m.setDetails) {
      if (!s || s.isWalkover) continue;
      const player = Number(s.playerPoints);
      const opp = Number(s.opponentPoints);
      if (Number.isFinite(player) && Number.isFinite(opp) && player >= 0 && opp >= 0) {
        out.pointsWon += player;
        out.pointsLost += opp;
        if (player > opp) out.setsWon++;
        else if (opp > player) out.setsLost++;
        counted++;
      }
    }
    out.hasSetDetails = counted > 0;
    return out;
  }
  for (const raw of m.sets || []) {
    const match = String(raw).trim().match(/^(\d+)\s*:\s*(\d+)$/);
    if (!match) continue; // Symbolic "+8" / "-9" strings never become invented point totals.
    const a = Number(match[1]);
    const b = Number(match[2]);
    out.pointsWon += a;
    out.pointsLost += b;
    if (a > b) out.setsWon++;
    else if (b > a) out.setsLost++;
    out.hasSetDetails = true;
  }
  return out;
}

export interface PlayedSingles {
  id: string;
  date: string; // YYYY-MM-DD, valid and not in the future
  result: 'WIN' | 'LOSS';
  score: string;
  opponentName: string;
  opponentKey: string;
  opponentId?: string;
  competition: string;
  category: 'liga' | 'turnaj' | 'priatelsky';
  source: 'SSTZ' | 'SSTZ_TOURNAMENT' | 'manual';
  isSstz: boolean;
  isWalkover: boolean;
  racketId?: string;
  activityId?: string;
  matchId?: string;
  setsWon: number;
  setsLost: number;
  pointsWon: number;
  pointsLost: number;
  hasSetDetails: boolean;
}

export interface PlayedSinglesInput {
  activities: ActivityRecord[];
  matches: MatchRecord[];
}

/**
 * Single source of truth for individual duel statistics across Goals, ELO,
 * Leaderboard, Period comparison and PDF export.
 * Excludes planned events, team-only scores, doubles, future matches and manual
 * duplicates that were later confirmed from official SSTZ imports.
 */
export function collectPlayedSingles(
  activities: ActivityRecord[],
  matches: MatchRecord[],
  ignoredMerges: string[] = [],
  now: Date = new Date(),
): PlayedSingles[] {
  const today = localTodayIso(now);
  const mergedManualIds = new Set(
    mergeCandidates(matches, ignoredMerges).map((pair) => pair.manual.id),
  );
  const usedIds = new Set<string>();
  const usedActivityLinks = new Set<string>();
  const out: PlayedSingles[] = [];

  for (const m of matches || []) {
    if (!m || isTeamLevelMatch(m)) continue;
    if (!['WIN', 'LOSS'].includes(m.result)) continue;
    const date = normalizeDiaryDate(m.date);
    if (!date || date > today || usedIds.has(m.id)) continue;
    const isOfficial = m.source === 'SSTZ' || m.source === 'SSTZ_TOURNAMENT';
    if (!isOfficial && mergedManualIds.has(m.id)) continue;
    usedIds.add(m.id);
    if (m.sourceActivityId) usedActivityLinks.add(m.sourceActivityId);
    const category: PlayedSingles['category'] = isTeamCategory(m) ? 'liga' : isTournamentMatch(m) ? 'turnaj' : 'priatelsky';
    const opponentName = (m.opponentName || 'Neznámy súper').trim() || 'Neznámy súper';
    const stats = setStatsFromMatch(m);
    out.push({
      id: m.id,
      date,
      result: m.result,
      score: m.score || '',
      opponentName,
      opponentKey: personNameKey(opponentName),
      opponentId: m.opponentId,
      competition: m.tournamentName || m.leagueName || m.competition || 'Zápas',
      category,
      source: m.source === 'SSTZ' || m.source === 'SSTZ_TOURNAMENT' ? m.source : 'manual',
      isSstz: isOfficial,
      isWalkover: Boolean(m.isWalkover),
      racketId: m.racketId,
      activityId: m.sourceActivityId,
      matchId: m.id,
      ...stats,
    });
  }

  const linkedActivityMatchIds = new Set(matches.map((m) => m.id));

  for (const a of activities || []) {
    if (!a || a.planned || !['priatelsky', 'liga', 'turnaj'].includes(a.category)) continue;
    if (a.matchResult !== 'WIN' && a.matchResult !== 'LOSS') continue;
    if (a.linkedMatchId && linkedActivityMatchIds.has(a.linkedMatchId)) continue;
    if (usedActivityLinks.has(a.id)) continue;
    const date = normalizeDiaryDate(a.date);
    if (!date || date > today) continue;
    const key = `activity:${a.id}`;
    if (usedIds.has(key)) continue;
    usedIds.add(key);
    const opponentName = (a.opponentName || 'Neznámy súper').trim() || 'Neznámy súper';
    out.push({
      id: key,
      date,
      result: a.matchResult,
      score: a.matchScore || '',
      opponentName,
      opponentKey: personNameKey(opponentName),
      opponentId: a.opponentId,
      competition:
        a.category === 'turnaj'
          ? a.title || 'Turnaj'
          : a.category === 'liga'
            ? a.leagueName || 'Liga'
            : 'Priateľský zápas',
      category: a.category as 'liga' | 'turnaj' | 'priatelsky',
      source: 'manual',
      isSstz: false,
      isWalkover: false,
      racketId: a.racketId,
      activityId: a.id,
      setsWon: 0,
      setsLost: 0,
      pointsWon: 0,
      pointsLost: 0,
      hasSetDetails: false,
    });
  }

  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.id.localeCompare(b.id, 'sk', { numeric: true }),
  );
}

function isTeamCategory(m: MatchRecord): boolean {
  return m.source === 'SSTZ' || Boolean(m.leagueName) || /liga/i.test(m.competition || '');
}

function isTournamentMatch(m: MatchRecord): boolean {
  return m.source === 'SSTZ_TOURNAMENT' || Boolean(m.tournamentName) || /turnaj/i.test(m.competition || '');
}

export interface PeriodSummary {
  from: string;
  to: string;
  played: number;
  wins: number;
  losses: number;
  winRate: number | null;
  sstzPlayed: number;
  sstzWins: number;
  leaguePlayed: number;
  tournamentMatches: number;
  friendlyPlayed: number;
  tournaments: number;
  trainings: number;
  trainingMinutes: number;
  trainingHours: number; // rounded to 1 decimal
  activeDays: number;
  bestWinStreak: number;
  setsWon: number;
  setsLost: number;
  pointsWon: number;
  pointsLost: number;
  matchesWithSetStats: number;
  doublesPlayed: number;
  doublesWins: number;
}

export function summarizePeriod(
  playedSingles: PlayedSingles[],
  activities: ActivityRecord[],
  from: string,
  to: string,
  todayIso: string = localTodayIso(),
  doublesMatches: DoublesMatchRecord[] = [],
): PeriodSummary {
  const effectiveTo = to > todayIso ? todayIso : to;
  const inRange = (iso: string) =>
    Boolean(iso && iso >= from && iso <= to && iso <= todayIso);
  const played = playedSingles.filter((p) => inRange(p.date));
  const training = activities.filter(
    (a) =>
      a.category === 'tréning' &&
      !a.planned &&
      inRange(normalizeDiaryDate(a.date)),
  );
  const wins = played.filter((p) => p.result === 'WIN').length;
  let streak = 0;
  let bestWinStreak = 0;
  for (const p of [...played].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    if (p.result === 'WIN') {
      streak++;
      bestWinStreak = Math.max(bestWinStreak, streak);
    } else {
      streak = 0;
    }
  }
  const trainingMinutes = training.reduce(
    (sum, a) => sum + (Number.isFinite(a.durationMinutes) ? Math.max(0, a.durationMinutes) : 0),
    0,
  );
  const tournamentKeys = new Set(
    played
      .filter((p) => p.category === 'turnaj')
      .map((p) => p.competition || p.id),
  );
  const doubles = doublesMatches.filter((m) => inRange(normalizeDiaryDate(m.date)));
  const points = played.reduce(
    (acc, p) => {
      acc.setsWon += p.setsWon;
      acc.setsLost += p.setsLost;
      acc.pointsWon += p.pointsWon;
      acc.pointsLost += p.pointsLost;
      if (p.hasSetDetails) acc.matchesWithSetStats++;
      return acc;
    },
    { setsWon: 0, setsLost: 0, pointsWon: 0, pointsLost: 0, matchesWithSetStats: 0 },
  );

  return {
    from,
    to,
    played: played.length,
    wins,
    losses: played.length - wins,
    winRate: played.length ? Math.round((100 * wins) / played.length) : null,
    sstzPlayed: played.filter((p) => p.isSstz).length,
    sstzWins: played.filter((p) => p.isSstz && p.result === 'WIN').length,
    leaguePlayed: played.filter((p) => p.category === 'liga').length,
    tournamentMatches: played.filter((p) => p.category === 'turnaj').length,
    friendlyPlayed: played.filter((p) => p.category === 'priatelsky').length,
    tournaments: tournamentKeys.size,
    trainings: training.length,
    trainingMinutes,
    trainingHours: Math.round((trainingMinutes / 60) * 10) / 10,
    activeDays: new Set([
      ...played.map((p) => p.date),
      ...training.map((a) => normalizeDiaryDate(a.date)),
    ]).size,
    bestWinStreak,
    ...points,
    doublesPlayed: doubles.length,
    doublesWins: doubles.filter((m) => m.result === 'WIN').length,
  };
}

export interface OpponentPeriodStat {
  key: string;
  name: string;
  played: number;
  wins: number;
  losses: number;
  winRate: number;
}

export function topOpponentsInPeriod(
  playedSingles: PlayedSingles[],
  from: string,
  to: string,
  todayIso: string = localTodayIso(),
  limit = 5,
): OpponentPeriodStat[] {
  const map = new Map<string, OpponentPeriodStat>();
  for (const p of playedSingles) {
    if (p.date < from || p.date > to || p.date > todayIso) continue;
    const cur = map.get(p.opponentKey) || {
      key: p.opponentKey,
      name: p.opponentName,
      played: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
    };
    cur.played++;
    if (p.result === 'WIN') cur.wins++;
    else cur.losses++;
    cur.winRate = Math.round((100 * cur.wins) / cur.played);
    map.set(p.opponentKey, cur);
  }
  return [...map.values()]
    .sort((a, b) => b.played - a.played || b.wins - a.wins || a.name.localeCompare(b.name, 'sk'))
    .slice(0, limit);
}
