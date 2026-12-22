import type { TrackedRival } from '../types/hub';
import { expectedWinProbability } from './elo.ts';
import {
  currentSeasonLabel,
  monthBounds,
  seasonBounds,
  summarizePeriod,
  addDaysIso,
  localTodayIso,
  type PlayedSingles,
} from './performance.ts';
import type { ActivityRecord } from '../types';

export interface LocalPlayerComparisonRow {
  id: string;
  name: string;
  isMe: boolean;
  club: string;
  elo: number | null; // null when player has no matches in comparison pool
  poolGames: number;
  poolWins: number;
  poolLosses: number;
  poolWinRate: number | null;
  // My personal activity numbers (only populated on my row; rivals/opponents stay null)
  monthWins: number | null;
  monthPlayed: number | null;
  monthTrainings: number | null;
  monthMinutes: number | null;
  thirtyWins: number | null;
  thirtyPlayed: number | null;
  thirtyTrainings: number | null;
  thirtyMinutes: number | null;
  seasonWins: number | null;
  seasonPlayed: number | null;
  lastPlayedDate: string;
  note?: string;
}

export interface LocalPoolOptions {
  meName: string;
  myClub?: string;
  initialElo: number;
  kFactor: number;
  excludeWalkovers: boolean;
  activities: ActivityRecord[];
  rivals: TrackedRival[];
  now?: Date;
}

/**
 * Builds a local comparison pool from my played singles.
 * Every duel in my records is between me and one opponent:
 * - if my result is WIN -> I get the win, the opponent gets a loss;
 * - if my result is LOSS -> the opponent gets the win, I get a loss.
 * ELO updates are zero-sum in the pool. Explicit tracked rivals with no recorded
 * duels appear with elo = null ("–") rather than a fabricated rating.
 */
export function buildLocalComparisonRows(
  playedSingles: PlayedSingles[],
  options: LocalPoolOptions,
): LocalPlayerComparisonRow[] {
  const now = options.now || new Date();
  const today = localTodayIso(now);
  const ym = today.slice(0, 7);
  const mb = monthBounds(ym);
  const season = seasonBounds(currentSeasonLabel(now));
  const last30From = addDaysIso(today, -29);

  const filtered = playedSingles.filter(
    (p) => !(p.isWalkover && options.excludeWalkovers),
  );

  const initial = Math.max(100, Math.round(options.initialElo || 1200));
  const k = Math.max(4, Math.min(128, options.kFactor || 32));

  const ratings = new Map<string, number>();
  const stats = new Map<string, { name: string; games: number; wins: number; lastDate: string }>();
  const getEntry = (key: string, name: string) => {
    if (!ratings.has(key)) ratings.set(key, initial);
    const existing = stats.get(key);
    if (existing) {
      existing.name = name;
      return existing;
    }
    const row = { name, games: 0, wins: 0, lastDate: '' };
    stats.set(key, row);
    return row;
  };

  const sorted = [...filtered].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );

  for (const match of sorted) {
    const meKey = '__me__';
    const oppKey = `opp:${match.opponentKey}`;
    getEntry(meKey, options.meName || 'Ja');
    getEntry(oppKey, match.opponentName);

    const rMe = ratings.get(meKey)!;
    const rOpp = ratings.get(oppKey)!;
    const expectedMe = expectedWinProbability(rMe, rOpp);
    const scoreMe = match.result === 'WIN' ? 1 : 0;
    const changeMe = k * (scoreMe - expectedMe);

    ratings.set(meKey, Math.round(rMe + changeMe));
    ratings.set(oppKey, Math.max(100, Math.round(rOpp - changeMe)));

    // My perspective -> opponents' perspective:
    const meEntry = stats.get(meKey)!;
    meEntry.games++;
    if (scoreMe) meEntry.wins++;
    meEntry.lastDate = match.date;

    const oppEntry = stats.get(oppKey)!;
    oppEntry.games++;
    if (!scoreMe) oppEntry.wins++; // Opponent's win is my loss!
    oppEntry.lastDate = match.date;
  }

  const out: LocalPlayerComparisonRow[] = [];
  for (const [key, entry] of stats.entries()) {
    const isMe = key === '__me__';
    const row: LocalPlayerComparisonRow = {
      id: key,
      name: entry.name,
      isMe,
      club: isMe ? options.myClub || '' : '',
      elo: entry.games > 0 ? Math.round(ratings.get(key)!) : null,
      poolGames: entry.games,
      poolWins: entry.wins,
      poolLosses: entry.games - entry.wins,
      poolWinRate: entry.games ? Math.round((100 * entry.wins) / entry.games) : null,
      monthWins: null,
      monthPlayed: null,
      monthTrainings: null,
      monthMinutes: null,
      thirtyWins: null,
      thirtyPlayed: null,
      thirtyTrainings: null,
      thirtyMinutes: null,
      seasonWins: null,
      seasonPlayed: null,
      lastPlayedDate: entry.lastDate,
      note: isMe ? 'Moje osobné výsledky' : 'Výsledky zo zápasov proti tebe',
    };
    if (isMe) {
      const mSum = summarizePeriod(filtered, options.activities, mb.from, mb.to, today);
      const tSum = summarizePeriod(filtered, options.activities, last30From, today, today);
      const sSum = summarizePeriod(filtered, options.activities, season.from, season.to, today);
      row.monthWins = mSum.wins;
      row.monthPlayed = mSum.played;
      row.monthTrainings = mSum.trainings;
      row.monthMinutes = mSum.trainingMinutes;
      row.thirtyWins = tSum.wins;
      row.thirtyPlayed = tSum.played;
      row.thirtyTrainings = tSum.trainings;
      row.thirtyMinutes = tSum.trainingMinutes;
      row.seasonWins = sSum.wins;
      row.seasonPlayed = sSum.played;
    }
    out.push(row);
  }

  // Add explicitly followed rivals who don't already appear above.
  const existingNames = new Set(
    out.filter((r) => !r.isMe).map((r) => r.name.trim().toLowerCase()),
  );
  for (const rival of options.rivals || []) {
    const clean = (rival.name || '').trim();
    if (!clean || existingNames.has(clean.toLowerCase())) continue;
    out.push({
      id: `rival:${rival.id}`,
      name: clean,
      isMe: false,
      club: '',
      elo: null,
      poolGames: 0,
      poolWins: 0,
      poolLosses: 0,
      poolWinRate: null,
      monthWins: null,
      monthPlayed: null,
      monthTrainings: null,
      monthMinutes: null,
      thirtyWins: null,
      thirtyPlayed: null,
      thirtyTrainings: null,
      thirtyMinutes: null,
      seasonWins: null,
      seasonPlayed: null,
      lastPlayedDate: '',
      note: 'Sledovaný hráč bez spoločných zápasov — môžeš načítať oficiálne body SSTZ nižšie',
    });
  }

  return out;
}
