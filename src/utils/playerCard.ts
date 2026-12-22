import type {
  ActivityRecord,
  DoublesMatchRecord,
  MatchRecord,
  SSTZProfile,
  SSTZTournamentProfile,
} from '../types';
import type {
  PlayerGoal,
  EloSettings,
  PlayerSstzRankingsData,
  StatCardPreferences,
} from '../types/hub';
import {
  currentSeasonLabel,
  localTodayIso,
  monthBounds,
  seasonBounds,
  seasonLabel,
  summarizePeriod,
  topOpponentsInPeriod,
  shiftMonth,
  type PlayedSingles,
} from './performance.ts';
import { computeElo, ELO_SCOPE_LABELS, eloDeltaBetween } from './elo.ts';
import { evaluateGoal } from './goals.ts';
import { currentMonth, recapLabel } from './recaps.ts';

export interface PlayerCardInput {
  preferences: StatCardPreferences;
  activities: ActivityRecord[];
  matches: MatchRecord[];
  doublesMatches: DoublesMatchRecord[];
  playedSingles: PlayedSingles[];
  goals: PlayerGoal[];
  eloSettings: EloSettings;
  sstzProfile: SSTZProfile | null;
  tournamentProfile: SSTZTournamentProfile | null;
  accountDisplayName?: string;
  accountClub?: string;
  /**
   * Only pass an object obtained from the live official SSTZ rankings endpoint.
   * Stored historical club points must NEVER be passed here.
   */
  officialRankings?: PlayerSstzRankingsData | null;
  /** Pre-resolved (signed URL or compressed data URL) image for prefs.photoId. */
  photoDataUrl?: string;
  now?: Date;
}

export interface PlayerCardData {
  title: string;
  subtitle: string;
  playerName: string;
  clubText: string;
  from: string;
  to: string;
  periodLabel: string;
  generatedAt: string;
  theme: StatCardPreferences['theme'];
  showResults: boolean;
  showTrainings: boolean;
  showSstzCareer: boolean;
  photoDataUrl: string;
  note: string;
  summary: {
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
    trainingHours: number;
    activeDays: number;
    bestWinStreak: number;
    setsWon: number;
    setsLost: number;
    pointsWon: number;
    pointsLost: number;
    doublesPlayed: number;
    doublesWins: number;
  };
  elo: {
    visible: boolean;
    scopeLabel: string;
    current: number;
    peak: number;
    games: number;
    delta: number;
    disclaimer: string;
  };
  monthly: {
    label: string;
    from: string;
    to: string;
    played: number;
    wins: number;
    losses: number;
    winRate: number | null;
    trainingHours: number;
    elo: number;
  }[];
  opponents: { name: string; played: number; wins: number; losses: number; winRate: number }[];
  sstzCareer: {
    connected: boolean;
    name: string;
    association: string;
    clubName: string;
    singlesWon: number;
    singlesPlayed: number;
    doublesWon: number;
    doublesPlayed: number;
    seasons: { season: string; league: string; singles: string; doubles: string }[];
  };
  official: null | {
    rankings: { category: string; position: string; points: string }[];
    checkedAt: string;
    sourceUrl: string;
  };
  goals: { title: string; label: string; percent: number }[];
}

const SK_MONTHS_SHORT = [
  'jan', 'feb', 'mar', 'apr', 'máj', 'jún',
  'júl', 'aug', 'sep', 'okt', 'nov', 'dec',
];

export function resolveCardPeriod(prefs: StatCardPreferences, now: Date = new Date()): {
  from: string;
  to: string;
  label: string;
} {
  const today = localTodayIso(now);
  if (prefs.periodMode === 'month') {
    const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(prefs.month) ? prefs.month : currentMonth(now);
    const { from, to } = monthBounds(ym);
    return { from, to, label: recapLabel(ym) };
  }
  if (prefs.periodMode === '30days') {
    const end = new Date(`${today}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() - 29);
    const from = end.toISOString().slice(0, 10);
    return { from, to: today, label: `Posledných 30 dní (${fmtShort(from)} – ${fmtShort(today)})` };
  }
  if (prefs.periodMode === 'season') {
    const label = currentSeasonLabel(now);
    const { from, to } = seasonBounds(label);
    return { from, to, label: `Sezóna ${label}` };
  }
  if (prefs.periodMode === 'custom') {
    let from = prefs.customFrom || today.slice(0, 8) + '01';
    let to = prefs.customTo || today;
    if (to < from) [from, to] = [to, from];
    return { from, to, label: `${fmtShort(from)} – ${fmtShort(to)}` };
  }
  return { from: '1900-01-01', to: today, label: 'Celá dostupná história' };
}

function fmtShort(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  return `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.${iso.slice(0, 4)}`;
}

export function buildPlayerCardData(input: PlayerCardInput): PlayerCardData {
  const now = input.now || new Date();
  const today = localTodayIso(now);
  const period = resolveCardPeriod(input.preferences, now);
  const prefs = input.preferences;
  const summaryFull = summarizePeriod(
    input.playedSingles,
    input.activities,
    period.from,
    period.to,
    today,
    prefs.showDoubles ? input.doublesMatches : [],
  );
  const eloFull = computeElo(input.playedSingles, input.eloSettings);
  const delta = eloDeltaBetween(eloFull.history, period.from, period.to, today);
  const profile = input.sstzProfile;

  const playerName =
    prefs.playerName.trim() ||
    profile?.name?.trim() ||
    input.tournamentProfile?.name?.trim() ||
    input.accountDisplayName?.trim() ||
    'Hráč SpinTrack';
  const clubText =
    prefs.clubText.trim() ||
    profile?.clubName?.trim() ||
    input.accountClub?.trim() ||
    'Klub nezadaný';

  // Monthly breakdown across the selected period (bounded to at most 18 buckets).
  const monthly: PlayerCardData['monthly'] = [];
  let cursor = period.from.slice(0, 7);
  const lastMonth = period.to.slice(0, 7);
  let guard = 0;
  while (cursor <= lastMonth && guard < 24) {
    guard++;
    const mb = monthBounds(cursor);
    const mFrom = mb.from < period.from ? period.from : mb.from;
    const mTo = mb.to > period.to ? period.to : mb.to;
    if (mFrom <= today && mFrom <= mTo) {
      const s = summarizePeriod(input.playedSingles, input.activities, mFrom, mTo, today);
      const eloAtEnd = lastEloAt(eloFull.history, mTo, eloFull.initial, today);
      const [y, m] = cursor.split('-').map(Number);
      monthly.push({
        label: `${SK_MONTHS_SHORT[(m || 1) - 1]} ${y}`,
        from: mFrom,
        to: mTo,
        played: s.played,
        wins: s.wins,
        losses: s.losses,
        winRate: s.winRate,
        trainingHours: s.trainingHours,
        elo: eloAtEnd,
      });
    }
    cursor = shiftMonth(cursor, 1);
  }

  const opponents = topOpponentsInPeriod(
    input.playedSingles,
    period.from,
    period.to,
    today,
    8,
  );

  const seasons: PlayerCardData['sstzCareer']['seasons'] = [];
  if (profile?.seasonsBreakdown?.length) {
    for (const s of [...profile.seasonsBreakdown].sort((a, b) =>
      seasonLabelFromName(b.season) - seasonLabelFromName(a.season),
    ).slice(0, 8)) {
      seasons.push({
        season: s.season,
        league: (s.leagues || []).join(', ') || 'Liga',
        singles: `${s.singlesWon}/${s.singles}`,
        doubles: s.doubles ? `${s.doublesWon}/${s.doubles}` : '–',
      });
    }
  }

  const official =
    prefs.showSstz && input.officialRankings && input.officialRankings.rankings.length
      ? {
          rankings: input.officialRankings.rankings.slice(0, 8).map((r) => ({
            category: r.category,
            position: r.position != null ? `#${r.position}` : '–',
            points: r.points != null ? `${r.points} bodov` : '–',
          })),
          checkedAt: formatCheckedAt(input.officialRankings.checkedAt),
          sourceUrl: input.officialRankings.rankingsUrl || `https://www.sstz.sk/hraci/${input.officialRankings.id}`,
        }
      : null;

  const goals = prefs.showGoals
    ? input.goals
        .map((g) => ({ goal: g, p: evaluateGoal(g, input.playedSingles, input.activities, now) }))
        .filter(({ p }) => p.to >= period.from && p.from <= period.to)
        .slice(0, 5)
        .map(({ goal, p }) => ({
          title: goal.title || goalMetricShort(goal.metric),
          label: `${formatGoalValue(goal.metric, p.exactCurrent)} / ${formatGoalValue(goal.metric, p.target)}${goal.metric === 'winRate' ? ' %' : ''} · ${p.periodLabel}`,
          percent: p.percent,
        }))
    : [];

  return {
    title: 'ŠTATISTICKÁ KARTA HRAČA',
    subtitle: `SpinTrack · Prepojené výsledky denníka a SSTZ (${period.label})`,
    playerName,
    clubText,
    from: period.from,
    to: period.to,
    periodLabel: period.label,
    generatedAt: now.toLocaleString('sk-SK'),
    theme: prefs.theme,
    showResults: prefs.showResults,
    showTrainings: prefs.showTrainings,
    showSstzCareer: prefs.showSstz,
    photoDataUrl: prefs.photoId ? input.photoDataUrl || '' : '',
    note: prefs.note.trim(),
    summary: {
      played: summaryFull.played,
      wins: summaryFull.wins,
      losses: summaryFull.losses,
      winRate: summaryFull.winRate,
      sstzPlayed: summaryFull.sstzPlayed,
      sstzWins: summaryFull.sstzWins,
      leaguePlayed: summaryFull.leaguePlayed,
      tournamentMatches: summaryFull.tournamentMatches,
      friendlyPlayed: summaryFull.friendlyPlayed,
      tournaments: summaryFull.tournaments,
      trainings: summaryFull.trainings,
      trainingHours: summaryFull.trainingHours,
      activeDays: summaryFull.activeDays,
      bestWinStreak: summaryFull.bestWinStreak,
      setsWon: summaryFull.setsWon,
      setsLost: summaryFull.setsLost,
      pointsWon: summaryFull.pointsWon,
      pointsLost: summaryFull.pointsLost,
      doublesPlayed: prefs.showDoubles ? summaryFull.doublesPlayed : 0,
      doublesWins: prefs.showDoubles ? summaryFull.doublesWins : 0,
    },
    elo: {
      visible: prefs.showElo,
      scopeLabel: ELO_SCOPE_LABELS[input.eloSettings.scope] || 'Všetky dvojhry',
      current: eloFull.current,
      peak: eloFull.peak,
      games: eloFull.games,
      delta,
      disclaimer: 'Orientačné ELO SpinTrack – nie oficiálny rebríček SSTZ',
    },
    monthly: prefs.showResults ? monthly : [],
    opponents: prefs.showOpponents ? opponents : [],
    sstzCareer: {
      connected: Boolean(profile || input.tournamentProfile),
      name: profile?.name || input.tournamentProfile?.name || '',
      association: profile?.association || '',
      clubName: profile?.clubName || input.tournamentProfile?.clubName || '',
      singlesWon: profile?.singlesStats?.won ?? 0,
      singlesPlayed: profile?.singlesStats?.played ?? 0,
      doublesWon: profile?.doublesStats?.won ?? 0,
      doublesPlayed: profile?.doublesStats?.played ?? 0,
      seasons,
    },
    official,
    goals,
  };
}

function seasonLabelFromName(text: string): number {
  const m = String(text || '').match(/(\d{4})/);
  return m ? Number(m[1]) : 0;
}

function lastEloAt(
  history: { date: string; after: number }[],
  to: string,
  fallback: number,
  today: string,
): number {
  const cap = to > today ? today : to;
  let value = fallback;
  for (const item of history) {
    if (item.date <= cap) value = item.after;
    else break;
  }
  return Math.round(value);
}

function formatCheckedAt(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleString('sk-SK') : iso;
}

function goalMetricShort(metric: PlayerGoal['metric']): string {
  switch (metric) {
    case 'wins': return 'Výhry';
    case 'matches': return 'Odohrané zápasy';
    case 'sstzWins': return 'Výhry SSTZ';
    case 'trainings': return 'Tréningy';
    case 'trainingMinutes': return 'Hodiny tréningu';
    case 'winRate': return 'Úspešnosť';
    default: return 'Aktívne dni';
  }
}

function formatGoalValue(metric: PlayerGoal['metric'], value: number): string {
  if (metric === 'trainingMinutes') return String(Math.round(value * 10) / 10);
  return String(Math.round(value));
}
