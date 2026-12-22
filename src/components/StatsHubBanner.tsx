import React, { useState } from 'react';
import { FileDown, Trophy, Target, TrendingUp, BarChart3, Camera, Bell } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useCommunity } from '../context/CommunityContext';
import { collectPlayedSingles } from '../utils/performance';
import { buildPlayerCardData } from '../utils/playerCard';
import { loadPhotoAsJpegDataUrl } from '../utils/photoStorage';
import { navigateToAppTab } from '../utils/hubNavigation';
import type { HubPanelTab } from '../utils/hubNavigation';

export const StatsHubBanner: React.FC = () => {
  const {
    cardPreferences,
    activities,
    matches,
    doublesMatches,
    ignoredMerges,
    goals,
    eloSettings,
    sstzProfile,
    tournamentProfile,
    photos,
  } = useApp();
  const { profile } = useCommunity();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const downloadQuickPdf = async () => {
    setBusy(true);
    setError('');
    try {
      let photoDataUrl: string | undefined;
      const selected = photos.find((p) => p.id === cardPreferences.photoId);
      if (selected) {
        try {
          photoDataUrl = (await loadPhotoAsJpegDataUrl(selected)) || undefined;
        } catch {
          photoDataUrl = undefined;
        }
      }
      const card = buildPlayerCardData({
        preferences: cardPreferences,
        activities,
        matches,
        doublesMatches,
        playedSingles: collectPlayedSingles(activities, matches, ignoredMerges),
        goals,
        eloSettings,
        sstzProfile,
        tournamentProfile,
        accountDisplayName: profile?.display_name || undefined,
        accountClub: profile?.club || undefined,
        officialRankings: undefined, // Never include stored/unverified official rankings automatically
        photoDataUrl,
      });
      const { downloadStatCardPdf } = await import('../utils/pdfExport');
      await downloadStatCardPdf(card);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF sa nepodarilo vytvoriť.');
    } finally {
      setBusy(false);
    }
  };

  const links: [HubPanelTab, string, typeof Trophy][] = [
    ['leaderboard', 'Rebríček', Trophy],
    ['goals', 'Ciele', Target],
    ['elo', 'ELO systém', TrendingUp],
    ['comparison', 'Porovnanie', BarChart3],
    ['photos', 'Fotografie', Camera],
    ['reminders', 'Pripomienky', Bell],
  ];

  return (
    <div className="glass-panel" style={{ padding: '20px 22px', borderRadius: 'var(--radius-lg)', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <strong style={{ fontSize: '1.02rem' }}>Štatistická karta PDF a prepojené štatistiky</strong>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
            Vygeneruj prehľadnú kartu pre súperov a koučov alebo skoč priamo do cieľov, ELO či porovnania období.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn-primary" onClick={downloadQuickPdf} disabled={busy} style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <FileDown size={16} /> {busy ? 'Generujem…' : 'Stiahnuť PDF štatistickú kartu'}
          </button>
          <button type="button" className="btn-secondary" onClick={() => navigateToAppTab('pdf')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            Upraviť kartu
          </button>
        </div>
      </div>
      {error && <p style={{ margin: 0, color: 'var(--accent-tt-red)', fontSize: '0.84rem' }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {links.map(([tab, label, Icon]) => (
          <button
            key={tab}
            type="button"
            className="btn-secondary"
            onClick={() => navigateToAppTab(tab)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', padding: '7px 12px' }}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
        Do PDF sa vloží aj tvoja vybraná fotka z galérie a zapnuté sekcie. Orientačné ELO SpinTrack sa vždy uvádza s poznámkou, že ide o orientačné hodnotenie a nie o oficiálny rebríček SSTZ.
      </p>
    </div>
  );
};
