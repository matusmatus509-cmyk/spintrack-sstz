import React from 'react';
import { Trophy, Target, TrendingUp, Camera, BarChart3, Bell, FileDown, Moon, Sun } from 'lucide-react';
import type { NavTab } from '../components/Navigation';
import { useTheme } from '../context/ThemeContext';
import type { HubPanelTab } from '../utils/hubNavigation';
import { LeaderboardPanel } from '../components/hub/LeaderboardPanel';
import { GoalsPanel } from '../components/hub/GoalsPanel';
import { EloPanel } from '../components/hub/EloPanel';
import { PhotosPanel } from '../components/hub/PhotosPanel';
import { ComparisonPanel } from '../components/hub/ComparisonPanel';
import { RemindersPanel } from '../components/hub/RemindersPanel';
import { PdfExportPanel } from '../components/hub/PdfExportPanel';
import './PlayerHub.css';

const SUB_NAV: { tab: HubPanelTab; label: string; Icon: typeof Trophy }[] = [
  { tab: 'leaderboard', label: 'Rebríček', Icon: Trophy },
  { tab: 'goals', label: 'Ciele', Icon: Target },
  { tab: 'elo', label: 'ELO', Icon: TrendingUp },
  { tab: 'photos', label: 'Fotografie', Icon: Camera },
  { tab: 'comparison', label: 'Porovnanie', Icon: BarChart3 },
  { tab: 'reminders', label: 'Pripomienky', Icon: Bell },
  { tab: 'pdf', label: 'Export PDF', Icon: FileDown },
];

export const PlayerHubView: React.FC<{
  section: HubPanelTab;
  onNavigate: (tab: NavTab) => void;
}> = ({ section, onNavigate }) => {
  const { theme, setPreference } = useTheme();
  const isDark = theme === 'dark';

  return (
    <div className="player-hub-shell">
      <div className="hub-subnav-bar glass-panel" role="region" aria-label="Prepínač častí progresu hráča">
        <div className="hub-subnav-pills" role="tablist" aria-label="Progres hráča">
          {SUB_NAV.map(({ tab, label, Icon }) => {
            const active = section === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                className={`hub-subnav-pill${active ? ' is-active' : ''}`}
                onClick={() => {
                  if (!active) onNavigate(tab);
                }}
              >
                <Icon size={16} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="hub-subnav-theme"
          onClick={() => setPreference(isDark ? 'light' : 'dark')}
          aria-label={isDark ? 'Prepnúť na svetlý režim' : 'Prepnúť na tmavý režim'}
          title="Tmavý režim – pohodlnejšie používanie"
        >
          {isDark ? <Sun size={16} /> : <Moon size={16} />}
          <span>{isDark ? 'Svetlý' : 'Tmavý'}</span>
        </button>
      </div>

      <div className="player-hub-body">
        {section === 'leaderboard' && (
          <LeaderboardPanel onOpenCommunity={() => {
            try {
              sessionStorage.setItem('spintrack_open_community_tab', 'clubs');
              sessionStorage.setItem('spintrack_open_club_section', 'leaderboard');
            } catch { /* ignore storage */ }
            onNavigate('community');
          }} />
        )}
        {section === 'goals' && <GoalsPanel />}
        {section === 'elo' && <EloPanel />}
        {section === 'photos' && (
          <PhotosPanel onNavigate={(tab) => onNavigate(tab as NavTab)} />
        )}
        {section === 'comparison' && <ComparisonPanel />}
        {section === 'reminders' && (
          <RemindersPanel onNavigate={(tab) => onNavigate(tab as NavTab)} />
        )}
        {section === 'pdf' && <PdfExportPanel />}
      </div>
    </div>
  );
};
