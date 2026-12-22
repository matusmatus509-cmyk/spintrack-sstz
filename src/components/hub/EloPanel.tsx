import React, { useMemo, useState } from 'react';
import { TrendingUp, Info, Settings2, ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { EloScope } from '../../types/hub';
import { computeElo, ELO_SCOPE_LABELS } from '../../utils/elo';
import { addDaysIso, collectPlayedSingles, localTodayIso } from '../../utils/performance';
import { OfficialSstzRankingCard } from './OfficialSstzRankingCard';
import type { PlayerSstzRankingsData } from '../../types/hub';

export const EloPanel: React.FC<{
  officialRankings?: PlayerSstzRankingsData | null;
  onOfficialLoaded?: (data: PlayerSstzRankingsData) => void;
}> = ({ officialRankings, onOfficialLoaded }) => {
  const {
    activities,
    matches,
    ignoredMerges,
    eloSettings,
    updateEloSettings,
  } = useApp();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const played = useMemo(
    () => collectPlayedSingles(activities, matches, ignoredMerges),
    [activities, matches, ignoredMerges],
  );
  const result = useMemo(() => computeElo(played, eloSettings), [played, eloSettings]);
  const opponentSeedOptions = useMemo(() => {
    const map = new Map<string, { key: string; name: string; games: number }>();
    for (const p of played) {
      const row = map.get(p.opponentKey) || { key: p.opponentKey, name: p.opponentName, games: 0 };
      row.name = p.opponentName;
      row.games++;
      map.set(p.opponentKey, row);
    }
    return [...map.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)).slice(0, 12);
  }, [played]);
  const today = localTodayIso();
  const last30Cutoff = addDaysIso(today, -29);
  const delta30 = result.history
    .filter((h) => h.date >= last30Cutoff)
    .reduce((acc, h) => acc + h.delta, 0);

  const points = result.history;
  const sparkPoints = useMemo(() => {
    const all = [{ after: result.initial, date: 'štart' }, ...points.map((p) => ({ after: p.after, date: p.date }))];
    if (all.length < 2) return [];
    const vals = all.map((v) => v.after);
    const min = Math.min(...vals) - 15;
    const max = Math.max(...vals) + 15;
    return all.map((p, i) => ({
      x: (i / (all.length - 1)) * 560 + 20,
      y: 180 - ((p.after - min) / Math.max(1, max - min)) * 150,
      label: p.date,
      value: p.after,
    }));
  }, [points, result.initial]);

  return (
    <div className="hub-stack">
      <section className="glass-panel hub-card hub-elo-hero">
        <div className="hub-elo-disclaimer" role="note">
          <Info size={17} /> <strong>Orientačné ELO SpinTrack — nie oficiálny rebríček SSTZ</strong>
        </div>
        <div className="hub-section-head">
          <div>
            <span className="eyebrow">VÝVOJ TVOJEJ FORMY</span>
            <h2><TrendingUp size={22} /> Orientačný ELO systém</h2>
          </div>
          <button type="button" className="btn-secondary hub-btn-small" onClick={() => setSettingsOpen((v) => !v)}>
            {settingsOpen ? <ChevronUp size={15} /> : <Settings2 size={15} />} Nastavenia výpočtu
          </button>
        </div>
        <p className="hub-muted-text">
          Počíta sa chronologicky zo všetkých tvojich započítaných individuálnych dvojhier (SSTZ liga, SSTZ turnaje aj tvoje vlastné zápisy).
          Každý nový súper začína na základnej hodnote {eloSettings.opponentInitialElo}, pri vzájomných dueloch si body prenášajú.
          Oficiálne body a poradie SSTZ sa sem nikdy nevklada.
        </p>

        <div className="hub-form-grid">
          <label>
            Rozsah zápasov do výpočtu
            <select value={eloSettings.scope} onChange={(e) => updateEloSettings({ scope: e.target.value as EloScope })}>
              {(Object.keys(ELO_SCOPE_LABELS) as EloScope[]).map((key) => (
                <option key={key} value={key}>{ELO_SCOPE_LABELS[key]}</option>
              ))}
            </select>
          </label>
          <label className="hub-check-label">
            <input
              type="checkbox"
              checked={eloSettings.includeWalkovers}
              onChange={(e) => updateEloSettings({ includeWalkovers: e.target.checked })}
            />
            Započítavať kontumácie (w.o.) do ELO (predvolene nie)
          </label>
        </div>

        {settingsOpen && (
          <div className="hub-form-grid hub-settings-box">
            <label>
              Tvoje štartovacie ELO
              <input
                type="number"
                min={100}
                max={4000}
                value={eloSettings.initialElo}
                onChange={(e) => updateEloSettings({ initialElo: Math.max(100, Math.min(4000, Number(e.target.value) || 1200)) })}
              />
            </label>
            <label>
              Štartové ELO neznámeho súpera
              <input
                type="number"
                min={100}
                max={4000}
                value={eloSettings.opponentInitialElo}
                onChange={(e) => updateEloSettings({ opponentInitialElo: Math.max(100, Math.min(4000, Number(e.target.value) || 1200)) })}
              />
            </label>
            <label>
              Koeficient K (húževnatosť zmien)
              <select value={eloSettings.kFactor} onChange={(e) => updateEloSettings({ kFactor: Number(e.target.value) })}>
                <option value={16}>K = 16 (pomalé zmeny)</option>
                <option value={24}>K = 24 (stredné)</option>
                <option value={32}>K = 32 (predvolené)</option>
                <option value={40}>K = 40 (rýchle zmeny)</option>
                <option value={64}>K = 64 (veľmi citlivé)</option>
              </select>
            </label>
            <div className="hub-span-2">
              {opponentSeedOptions.length > 0 && (
                <details>
                  <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                    Štartovacie odhadnuté ELO konkrétnych súperov (voliteľné)
                  </summary>
                  <p className="hub-muted-text hub-small-note" style={{ marginTop: 8 }}>
                    Každý súper začína na predvolenej hodnote ({eloSettings.opponentInitialElo}). Ak je niektorý súper známo silnejší alebo slabší, môžeš mu nastaviť iný počiatočný odhad pre výpočet tvojej očakávanej šance na výhru.
                  </p>
                  <div className="hub-form-grid">
                    {opponentSeedOptions.map((opp) => (
                      <label key={opp.key}>
                        {opp.name} ({opp.games} záp.)
                        <input
                          type="number"
                          min={100}
                          max={4000}
                          placeholder={`Predvolené (${eloSettings.opponentInitialElo})`}
                          value={eloSettings.opponentSeeds?.[opp.key] ?? ''}
                          onChange={(e) => {
                            const next = { ...(eloSettings.opponentSeeds || {}) };
                            const val = e.target.value.trim();
                            if (val === '') delete next[opp.key];
                            else next[opp.key] = Math.max(100, Math.min(4000, Number(val) || eloSettings.opponentInitialElo));
                            updateEloSettings({ opponentSeeds: next });
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </details>
              )}
            </div>
            <p className="hub-span-2 hub-muted-text hub-small-note">
              Vzorec: nové ELO = staré ELO + K × (skutočný výsledok − očakávaná pravdepodobnosť výhry). Súper vyrovnaného ELO prinesie pri výhre približne +K/2 bodov; výhra nad silnejším súperom pridá viac.
            </p>
          </div>
        )}

        <div className="hub-stat-grid hub-top-gap">
          <div className="hub-stat-tile">
            <span>Aktuálne orientačné ELO</span>
            <strong>{result.current}</strong>
            <small>{result.lastMatchDate ? `Posledný zápas: ${result.lastMatchDate.split('-').reverse().join('.')}` : 'Zatiaľ bez započítaných duelov'}</small>
          </div>
          <div className="hub-stat-tile">
            <span>Zmena za 30 dní</span>
            <strong className={delta30 >= 0 ? 'hub-text-pos' : 'hub-text-neg'}>{delta30 >= 0 ? `+${delta30}` : delta30}</strong>
            <small>Od {last30Cutoff.split('-').reverse().join('.')}</small>
          </div>
          <div className="hub-stat-tile">
            <span>Najvyššia hodnota (štart {result.initial})</span>
            <strong>{result.peak}</strong>
            <small>Minimum v série: {result.low}</small>
          </div>
          <div className="hub-stat-tile">
            <span>Započítané zápasy</span>
            <strong>{result.games}</strong>
            <small>{result.wins} výhier · {result.losses} prehier{result.winRate != null ? ` (${result.winRate} %)` : ''}</small>
          </div>
        </div>

        {sparkPoints.length >= 2 ? (
          <div className="hub-chart-wrap">
            <svg viewBox="0 0 600 210" className="hub-elo-chart" role="img" aria-label={`Priebeh orientačného ELO, aktuálna hodnota ${result.current}`}>
              <line x1="20" x2="580" y1={sparkPoints[0].y} y2={sparkPoints[0].y} className="hub-chart-baseline" strokeDasharray="4 4" />
              <polyline
                fill="none"
                className="hub-chart-line"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              />
              {sparkPoints.slice(1).map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r="3.5" className="hub-chart-dot">
                  <title>{`${p.label}: ${p.value}`}</title>
                </circle>
              ))}
              <text x="22" y="202" className="hub-chart-text">{sparkPoints[0].label}</text>
              <text x="578" y="202" textAnchor="end" className="hub-chart-text">posledný zápas: {result.current}</text>
            </svg>
          </div>
        ) : (
          <div className="hub-empty-inline">
            <p>Pre nakreslenie grafu potrebuješ aspoň 1 započítanú dvojhru v zvolenom rozsahu.</p>
            <p className="hub-muted-text">Importuj ligové alebo turnajové zápasy zo SSTZ alebo zapíš výsledok do denníka.</p>
          </div>
        )}
      </section>

      <section className="glass-panel hub-card">
        <div className="hub-section-head">
          <h3><TrendingUp size={18} /> Posledné zmeny ELO</h3>
          <span className="hub-muted-text">Zobrazujem chronologicky od najnovšieho</span>
        </div>
        {result.history.length ? (
          <div className="hub-list-stack">
            {[...result.history].reverse().slice(0, showAllHistory ? 200 : 15).map((h) => (
              <div key={h.id} className="hub-history-row">
                <span className={`hub-result-badge ${h.result === 'WIN' ? 'win' : 'loss'}`}>{h.result === 'WIN' ? 'V' : 'P'}</span>
                <div className="hub-grow">
                  <strong>{h.opponentName}</strong>
                  <small className="hub-muted-text">
                    {h.date.split('-').reverse().join('.')} · {h.competition}
                    {h.isWalkover ? ' · kontumácia' : ''}
                    {h.score ? ` · ${h.score}` : ''}
                  </small>
                </div>
                <div className="hub-history-right">
                  <b className={h.delta >= 0 ? 'hub-text-pos' : 'hub-text-neg'}>{h.delta >= 0 ? `+${h.delta}` : h.delta}</b>
                  <small className="hub-muted-text">→ {h.after}</small>
                </div>
              </div>
            ))}
            {result.history.length > 15 && (
              <button type="button" className="btn-secondary" onClick={() => setShowAllHistory((v) => !v)}>
                {showAllHistory ? 'Zobraziť menej' : `Zobraziť všetkých ${result.history.length} záznamov`}
              </button>
            )}
          </div>
        ) : (
          <p className="hub-muted-text">Zatiaľ žiadne zápasy v tomto výbere. Skús prepnúť rozsah na „Všetky dvojhry“.</p>
        )}
      </section>

      <section className="glass-panel hub-card">
        <div className="hub-section-head">
          <div>
            <h3>Prehľad súperov podľa ich orientačného ELO</h3>
            <p className="hub-muted-text">Prepočítané len z tvojich vzájomných duelov (začínajú na {eloSettings.opponentInitialElo}).</p>
          </div>
        </div>
        {result.opponents.length ? (
          <div className="hub-table-wrap">
            <table className="hub-table">
              <thead>
                <tr><th>Súper</th><th>Zápasy</th><th>V – P</th><th>Úspešnosť</th><th>Orientačné ELO</th></tr>
              </thead>
              <tbody>
                {result.opponents.slice(0, 30).map((o) => (
                  <tr key={o.key}>
                    <td><strong>{o.name}</strong></td>
                    <td>{o.games}</td>
                    <td>{o.wins}–{o.losses}</td>
                    <td>{o.winRate} %</td>
                    <td><b>{o.rating}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="hub-muted-text">Tabuľka sa naplní po započítaní prvých zápasov.</p>
        )}
      </section>

      <OfficialSstzRankingCard onLoaded={onOfficialLoaded} loadedData={officialRankings} />
    </div>
  );
};
