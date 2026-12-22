import React from 'react';
import { Trophy, TrendingUp, BarChart3, Camera, Info } from 'lucide-react';
import { OfficialSstzRankingCard } from './hub/OfficialSstzRankingCard';
import { navigateToAppTab } from '../utils/hubNavigation';
import type { HubPanelTab } from '../utils/hubNavigation';

export const SstzHubLinks: React.FC = () => {
  return (
    <div className="glass-panel" style={{ padding: '18px 18px', borderRadius: 'var(--radius-lg)', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <h3 style={{ margin: '0 0 4px', fontSize: '1rem' }}>Prepojenie so SSTZ: rebríček, ELO a výkonnosť</h3>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Tvoje importované zápasy zo SSTZ sa automaticky používajú v cieľoch, porovnaní období, štatistickej karte PDF aj v orientačnom ELO.
        </p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 10 }}>
        {(
          [
            ['leaderboard', Trophy, 'Rebríček hráčov', 'Porovnaj sa so súpermi a priateľmi'],
            ['elo', TrendingUp, 'Orientačné ELO', 'Tvoj vývoj formy zo zápasov SSTZ aj denníka'],
            ['comparison', BarChart3, 'Porovnanie sezón', 'Sezóna proti minulej sezóne, mesiac po mesiaci'],
            ['photos', Camera, 'Fotografie zo zápasov', 'Fotky pripojené k oficiálnym zápasom SSTZ'],
          ] as [HubPanelTab, typeof Trophy, string, string][]
        ).map(([tab, Icon, title, desc]) => (
          <button
            key={tab}
            type="button"
            className="btn-secondary"
            onClick={() => navigateToAppTab(tab)}
            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', textAlign: 'left', justifyContent: 'flex-start' }}
          >
            <Icon size={22} style={{ flexShrink: 0, color: 'var(--accent-tt-green)' }} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <strong style={{ fontSize: '0.88rem' }}>{title}</strong>
              <small style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 500, lineHeight: 1.35 }}>{desc}</small>
            </span>
          </button>
        ))}
      </div>

      <details className="sstz-official-rankings-details">
        <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: '0.88rem', color: 'var(--accent-tt-green)', padding: '6px 0' }}>
          <Info size={14} style={{ verticalAlign: -2, marginRight: 4 }} /> Načítať moje oficiálne body a poradie zo sstz.sk
        </summary>
        <p className="hub-muted-text" style={{ fontSize: '0.8rem', marginTop: 6, marginBottom: 10 }}>
          <strong>Orientačné ELO SpinTrack nie je oficiálny rebríček SSTZ.</strong> Oficiálne poradie a body berieme výlučne zo stránky hráča na <code>sstz.sk</code> (kde je iné ID ako v ligovej aplikácii stolnytenis.info).
        </p>
        <OfficialSstzRankingCard compact />
      </details>
    </div>
  );
};
