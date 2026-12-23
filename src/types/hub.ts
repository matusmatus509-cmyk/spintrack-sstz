// Types for the interconnected player progress hub.
// Personal records live in AppContext (localStorage + user_data backup).
// Only explicit opt-in summaries are shared to the community leaderboard.

export type PhotoCategory = 'equipment' | 'match' | 'training' | 'tournament' | 'club';

export interface PhotoItem {
  id: string;
  category: PhotoCategory;
  title: string;
  caption?: string;
  date: string; // YYYY-MM-DD
  /** Compressed local data URL used immediately and offline as a fallback. */
  src: string;
  /** Object path inside the private Supabase Storage bucket `player-photos`. */
  storagePath?: string;
  activityId?: string;
  matchId?: string;
  equipmentType?: 'racket' | 'blade' | 'rubber';
  equipmentId?: string;
  /** Official SSTZ reference (league or tournament identifier, descriptive only). */
  sstzId?: string;
  createdAt: string;
}

export type GoalMetric =
  | 'wins'
  | 'matches'
  | 'sstzWins'
  | 'trainings'
  | 'trainingMinutes'
  | 'winRate'
  | 'activeDays';

export type GoalPeriodType = 'month' | 'season' | '30days' | 'custom';

export interface PlayerGoal {
  id: string;
  title: string;
  metric: GoalMetric;
  target: number;
  period: GoalPeriodType;
  month?: string; // YYYY-MM
  season?: string; // e.g. '2026/27'
  from?: string; // YYYY-MM-DD for custom
  to?: string; // YYYY-MM-DD for custom
  createdAt: string;
}

export type EloScope = 'all' | 'sstz' | 'league' | 'tournaments' | 'manual';

export interface EloSettings {
  initialElo: number;
  opponentInitialElo: number;
  kFactor: number;
  includeWalkovers: boolean;
  scope: EloScope;
  /** Optional per-opponent starting ELO overrides (keyed by normalized name key). */
  opponentSeeds: Record<string, number>;
}

export interface ReminderPrefs {
  autoTrainings: boolean;
  autoSstzMatches: boolean;
  includePlannedEvents: boolean;
  defaultLeadMinutes: number;
  notificationsEnabled: boolean;
}

export interface ReminderOverride {
  enabled?: boolean;
  minutesBefore?: number;
}

/** A standalone reminder not tied to an existing diary activity or SSTZ fixture. */
export interface ReminderItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  location?: string;
  note?: string;
  minutesBefore: number;
  enabled: boolean;
  createdAt: string;
}

export interface ReminderEntry {
  key: string;
  source: 'diary' | 'sstz' | 'custom';
  kind: 'training' | 'match' | 'event' | 'custom';
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm (fallback used when upstream omits time)
  hasExactTime: boolean;
  location?: string;
  detail?: string;
  minutesBefore: number;
  enabled: boolean;
  eventStartMs: number;
  remindAtMs: number;
  activityId?: string;
  isPlannedActivity?: boolean;
}

export interface OfficialRankingItem {
  category: string;
  position: number | null;
  points: number | null;
  details: Record<string, string>;
}

export interface PlayerSstzRankingsData {
  id: string;
  name: string;
  clubName?: string;
  birthYear?: number | null;
  /** Complete official birth date, when SSTZ publishes one. */
  birthDate?: string | null;
  rankings: OfficialRankingItem[];
  rankingsUrl: string;
  profileUrl: string;
  checkedAt: string;
}

export interface StatCardPreferences {
  playerName: string; // '' = auto from connected SSTZ / account profile
  clubText: string; // '' = auto from connected SSTZ / account profile
  periodMode: 'month' | '30days' | 'season' | 'all' | 'custom';
  month: string; // '' = current month
  customFrom: string;
  customTo: string;
  theme: 'green' | 'blue' | 'graphite';
  showResults: boolean;
  showTrainings: boolean;
  showElo: boolean;
  showSstz: boolean;
  showDoubles: boolean;
  showGoals: boolean;
  showOpponents: boolean;
  photoId: string;
  note: string;
}

export interface CommunityLeaderboardEntry {
  owner_id: string;
  visibility: 'friends' | 'community';
  elo: number;
  elo_games: number;
  wins_month: number;
  played_month: number;
  wins_30d: number;
  played_30d: number;
  wins_season: number;
  played_season: number;
  trainings_month: number;
  trainings_30d: number;
  minutes_month: number;
  minutes_30d: number;
  sstz_points: number | null;
  sstz_position: number | null;
  sstz_category: string;
  sstz_checked_at: string | null;
  updated_at: string;
  display_name?: string;
  handle?: string;
  club?: string;
  author?: {
    id: string;
    display_name: string;
    handle: string;
    club: string;
  } | null;
}

export type LeaderboardMetricsPayload = Omit<
  CommunityLeaderboardEntry,
  'owner_id' | 'visibility' | 'updated_at' | 'author'
>;

export interface TrackedRival {
  id: string;
  name: string;
  opponentId?: string; // Reference to OpponentProfile.id if linked
  leaguePlayerId?: string;
  registryPlayerId?: string;
  addedAt: string;
}
