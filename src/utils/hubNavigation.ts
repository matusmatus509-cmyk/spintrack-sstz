import type { NavTab } from '../components/Navigation';

export type HubPanelTab =
  | 'leaderboard'
  | 'goals'
  | 'elo'
  | 'photos'
  | 'comparison'
  | 'reminders'
  | 'pdf';

export const HUB_PANEL_TABS: HubPanelTab[] = [
  'leaderboard',
  'goals',
  'elo',
  'photos',
  'comparison',
  'reminders',
  'pdf',
];

export const isHubPanelTab = (value: unknown): value is HubPanelTab =>
  HUB_PANEL_TABS.includes(value as HubPanelTab);

export const NAVIGATE_TAB_EVENT = 'spintrack:navigate-tab';

/** Navigates to any NavTab from components that do not receive onNavigate prop. */
export function navigateToAppTab(tab: NavTab): void {
  window.dispatchEvent(new CustomEvent<NavTab>(NAVIGATE_TAB_EVENT, { detail: tab }));
}
