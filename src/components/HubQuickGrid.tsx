import React from 'react';
import { Trophy, Target, UserCheck, Camera, BarChart3, Bell, FileDown, Moon, Sun } from 'lucide-react';
import type { NavTab } from './Navigation';
import { useTheme } from '../context/ThemeContext';

export const HubQuickGrid: React.FC<{ onNavigate: (tab: NavTab) => void }> = ({ onNavigate }) => {
  const { theme, setPreference } = useTheme();
  const isDark = theme === 'dark';

  const items = [
    { tab: 'leaderboard' as NavTab, Icon: Trophy, title: 'Rebríček', desc: 'Porovnávanie hráčov' },
    { tab: 'goals' as NavTab, Icon: Target, title: 'Ciele', desc: 'Napr. 20 výhier za mesiac' },
    { tab: 'opponents' as NavTab, Icon: UserCheck, title: 'Overiť súpera', desc: 'Rebríčky, ligy a posledné zápasy SSTZ' },
    { tab: 'photos' as NavTab, Icon: Camera, title: 'Fotografie', desc: 'Fotky výstroja a zápasov' },
    { tab: 'comparison' as NavTab, Icon: BarChart3, title: 'Porovnanie', desc: 'Výkonnosť medzi obdobiami' },
    { tab: 'reminders' as NavTab, Icon: Bell, title: 'Pripomienky', desc: 'Plánované tréningy' },
    { tab: 'pdf' as NavTab, Icon: FileDown, title: 'Export PDF', desc: 'Vlastná štatistická karta' },
  ];

  return (
    <section className="glass-panel home-progress-tools" aria-label="Progres a nástroje hráča" style={{ padding: '20px', marginBottom: 18, borderRadius: 'var(--radius-lg)' }}>
      <div className="hub-section-head" style={{ marginBottom: 14 }}>
        <div>
          <span className="eyebrow">NOVÉ MOŽNOSTI PRI STOLE</span>
          <h2 style={{ margin: '2px 0 0', fontSize: '1.12rem' }}>Progres a nástroje hráča</h2>
        </div>
      </div>
      <div className="home-tools-grid">
        {items.map(({ tab, Icon, title, desc }) => (
          <button key={tab} type="button" className="home-tool-card" onClick={() => onNavigate(tab)}>
            <span className="home-tool-icon"><Icon size={21} /></span>
            <span className="home-tool-text">
              <strong>{title}</strong>
              <small>{desc}</small>
            </span>
          </button>
        ))}
        <button
          type="button"
          className="home-tool-card"
          onClick={() => setPreference(isDark ? 'light' : 'dark')}
          aria-pressed={isDark}
          title="Pohodlnejšie používanie pri slabšom svetle"
        >
          <span className="home-tool-icon">{isDark ? <Sun size={21} /> : <Moon size={21} />}</span>
          <span className="home-tool-text">
            <strong>Tmavý režim</strong>
            <small>{isDark ? 'Zapnutý · klikom svetlý' : 'Vypnutý · pohodlnejšie večer'}</small>
          </span>
        </button>
      </div>
      <p style={{ margin: '12px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        Prepojené s tvojou denníkom, kalendárom, výbavou, klubom, komunitou aj oficiálnymi výsledkami SSTZ. Funguje aj bez prihlásenia.
      </p>
    </section>
  );
};
