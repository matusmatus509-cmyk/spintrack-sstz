import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard,
  Users,
  Shield,
  Layers,
  Calendar,
  Activity,
  BarChart3,
  TrendingUp,
  Target,
  Trophy,
  MoreHorizontal,
  ChevronRight,
  X,
  Plus,
  Search,
  Bell,
  Camera,
  FileDown,
  Moon,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTheme } from '../context/ThemeContext';
import { buildReminderEntries } from '../utils/reminders';
import { useDialog } from '../hooks/useDialog';

export type NavTab =
  | 'recaps'
  | 'community'
  | 'performance'
  | 'matches'
  | 'dashboard'
  | 'sstz'
  | 'opponents'
  | 'equipment'
  | 'calendar'
  | 'diary'
  | 'stats'
  | 'tournaments'
  | 'leaderboard'
  | 'goals'
  | 'elo'
  | 'photos'
  | 'comparison'
  | 'reminders'
  | 'pdf';
interface NavigationProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onAddActivity: () => void;
}
export const NAV_TABS = [
  { id: 'recaps' as NavTab, label: 'Zhrnutia', icon: BarChart3, description: 'Tvoje mesiace a roky pri stole' },
  {
    id: 'dashboard' as NavTab,
    label: 'Prehľad',
    icon: LayoutDashboard,
    description: 'Tvoj deň pri stole',
  },
  {
    id: 'sstz' as NavTab,
    label: 'SSTZ',
    icon: Shield,
    description: 'Import líg aj turnajov',
  },
  {
    id: 'diary' as NavTab,
    label: 'Aktivita',
    icon: Activity,
    description: 'Tréningy a zápasy',
  },
  {
    id: 'calendar' as NavTab,
    label: 'Kalendár',
    icon: Calendar,
    description: 'Najbližšie stretnutia',
  },
  { id: 'community' as NavTab, label: 'Komunita', icon: Users, description: 'Priatelia a spoločné tréningy' },
  {
    id: 'opponents' as NavTab,
    label: 'Súperi',
    icon: Target,
    description: 'Bilancia a taktika',
  },
  {
    id: 'tournaments' as NavTab,
    label: 'Turnaje',
    icon: Trophy,
    description: 'Turnajové zápasy zo SSTZ',
  },
  {
    id: 'equipment' as NavTab,
    label: 'Výstroj',
    icon: Layers,
    description: 'Rakety, drevá a poťahy',
  },
  { id: 'performance' as NavTab, label: 'Úspešnosť', icon: TrendingUp, description: 'Výsledky podľa sezón a líg' },
  { id: 'leaderboard' as NavTab, label: 'Rebríček', icon: Trophy, description: 'Porovnanie hráčov a oficiálne body SSTZ' },
  { id: 'goals' as NavTab, label: 'Ciele', icon: Target, description: 'Moje ciele (napr. 20 výhier za mesiac)' },
  { id: 'elo' as NavTab, label: 'ELO systém', icon: TrendingUp, description: 'Orientačné hodnotenie hráča' },
  { id: 'photos' as NavTab, label: 'Fotografie', icon: Camera, description: 'Fotografie výstroja a zápasov' },
  { id: 'comparison' as NavTab, label: 'Porovnanie', icon: BarChart3, description: 'Výkonnosť medzi obdobiami' },
  { id: 'reminders' as NavTab, label: 'Pripomienky', icon: Bell, description: 'Plánované tréningy a zápasy' },
  { id: 'pdf' as NavTab, label: 'Export PDF', icon: FileDown, description: 'Vlastná štatistická karta' },
  { id: 'matches' as NavTab, label: 'Zápasy', icon: Trophy, description: 'Všetky dvojhry a štvorhry' },
  {
    id: 'stats' as NavTab,
    label: 'Štatistiky',
    icon: BarChart3,
    description: 'Výkonnosť a odznaky',
  },
];

export const Navigation: React.FC<NavigationProps> = ({
  currentTab,
  onSelectTab,
  onAddActivity,
}) => {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { activities, teamSchedule, customReminders, reminderPrefs, reminderOverrides, dismissedReminders } = useApp();
  const { preference, setPreference } = useTheme();
  const dueCount = buildReminderEntries(activities, teamSchedule, customReminders, reminderPrefs, reminderOverrides)
    .filter(e => e.enabled && !dismissedReminders.includes(e.key) && e.remindAtMs <= Date.now() && e.eventStartMs >= Date.now() - 60 * 60_000).length;
  const dialogRef = useDialog(isMoreOpen, () => setIsMoreOpen(false));
  const primaryTabs = ['dashboard', 'diary', 'calendar'].map(id => NAV_TABS.find(tab => tab.id === id)!);
  const moreTabs = NAV_TABS.filter(tab => !primaryTabs.includes(tab));
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('sk');
  const visibleTabs = moreTabs.filter(tab => normalize(`${tab.label} ${tab.description}`).includes(normalize(query)));
  const select = (tab: NavTab) => {
    setIsMoreOpen(false);
    onSelectTab(tab);
  };
  const moreActive = moreTabs.some((tab) => tab.id === currentTab);
  return (
    <>
      <nav className="mobile-bottom-nav" aria-label="Mobilná navigácia">
        {primaryTabs.map(({ id, label, icon: Icon }) => (
          <React.Fragment key={id}>
            {id === 'calendar' && (
              <button className="mobile-nav-btn mobile-create" onClick={onAddActivity} aria-label="Pridať aktivitu">
                <span className="mobile-nav-icon"><Plus size={24} /></span>
                <span>Pridať</span>
              </button>
            )}
            <button
              className={`mobile-nav-btn ${currentTab === id ? 'is-active' : ''}`}
              aria-current={currentTab === id ? 'page' : undefined}
              onClick={() => select(id)}
            >
              <span className="mobile-nav-icon">
                <Icon size={22} strokeWidth={1.8} />
              </span>
              <span>{label}</span>
            </button>
          </React.Fragment>
        ))}
        <button
          className={`mobile-nav-btn ${moreActive || isMoreOpen ? 'is-active' : ''}`}
          aria-label="Viac sekcií"
          aria-expanded={isMoreOpen}
          aria-haspopup="dialog"
          onClick={() => { setQuery(''); setIsMoreOpen(true); }}
        >
          <span className="mobile-nav-icon" style={{ position: 'relative' }}>
            <MoreHorizontal size={23} />
            {dueCount > 0 && (
              <span style={{ position: 'absolute', top: -6, right: -9, background: 'var(--accent-tt-red)', color: '#fff', fontSize: '0.62rem', fontWeight: 800, borderRadius: 999, padding: '1px 5px', lineHeight: 1.4 }} aria-label={`${dueCount} pripomienok čaká`}>
                {dueCount > 9 ? '9+' : dueCount}
              </span>
            )}
          </span>
          <span>Viac</span>
        </button>
      </nav>
      {isMoreOpen &&
        createPortal(
          <div
            className="mobile-sheet-container nav-sheet-backdrop"
            onClick={() => setIsMoreOpen(false)}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="more-menu-title"
              tabIndex={-1}
              className="mobile-sheet-content nav-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="dialog-header">
                <div>
                  <span className="eyebrow">SPINTRACK</span>
                  <h2 id="more-menu-title">Viac z tvojej hry</h2>
                </div>
                <button
                  className="icon-button"
                  aria-label="Zavrieť menu"
                  onClick={() => setIsMoreOpen(false)}
                >
                  <X size={21} />
                </button>
              </div>
              <label className="nav-search"><Search size={18} /><span className="sr-only">Hľadať sekciu</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nájsť sekciu…" /></label>
              {normalize('Tmavý režim Pohodlnejšie používanie tmavý svetlý režim dark light').includes(normalize(query)) && (
                <div style={{ padding: '12px 14px', borderRadius: 16, border: '1px solid var(--border-subtle)', background: 'var(--bg-card)', marginBottom: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span className="more-menu-icon"><Moon size={21} /></span>
                    <div>
                      <strong style={{ color: 'var(--text-main)', display: 'block', fontSize: '0.92rem' }}>Tmavý režim</strong>
                      <small style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>Pohodlnejšie používanie pri slabom svetle</small>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }} role="group" aria-label="Nastavenie svetlého alebo tmavého režimu">
                    {([['light', 'Svetlý'], ['dark', 'Tmavý'], ['system', 'Podľa systému']] as const).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        aria-pressed={preference === val}
                        onClick={() => setPreference(val)}
                        style={{
                          padding: '8px 6px', borderRadius: 10, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                          border: preference === val ? '1px solid var(--action-primary)' : '1px solid var(--border-subtle)',
                          background: preference === val ? 'var(--action-primary)' : 'var(--bg-secondary)',
                          color: preference === val ? 'var(--on-primary)' : 'var(--text-main)',
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {visibleTabs.length === 0 && !(normalize('Tmavý režim Pohodlnejšie používanie tmavý svetlý režim dark light').includes(normalize(query))) && <p className="nav-search-empty">Žiadna sekcia sa nenašla.</p>}
              {visibleTabs.map(({ id, label, icon: Icon, description }) => (
                <button
                  key={id}
                  className={`more-menu-link ${currentTab === id ? 'is-active' : ''}`}
                  aria-current={currentTab === id ? 'page' : undefined}
                  onClick={() => select(id)}
                >
                  <span className="more-menu-icon">
                    <Icon size={23} />
                  </span>
                  <span>
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </span>
                  <ChevronRight size={19} />
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
