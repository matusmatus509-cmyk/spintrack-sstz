import type {
  EloSettings,
  ReminderPrefs,
  StatCardPreferences,
} from '../types/hub';

export const defaultEloSettings: EloSettings = {
  initialElo: 1200,
  opponentInitialElo: 1200,
  kFactor: 32,
  includeWalkovers: false,
  scope: 'all',
  opponentSeeds: {},
};

export const defaultReminderPrefs: ReminderPrefs = {
  autoTrainings: true,
  autoSstzMatches: true,
  includePlannedEvents: false,
  defaultLeadMinutes: 120,
  notificationsEnabled: false,
};

export const defaultCardPreferences: StatCardPreferences = {
  playerName: '',
  clubText: '',
  periodMode: 'month',
  month: '',
  customFrom: '',
  customTo: '',
  theme: 'green',
  showResults: true,
  showTrainings: true,
  showElo: true,
  showSstz: true,
  showDoubles: false,
  showGoals: true,
  showOpponents: true,
  photoId: '',
  note: '',
};
