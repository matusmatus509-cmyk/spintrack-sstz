import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trophy, Users, Globe2, UserPlus, RefreshCw, Send, ExternalLink, Info } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useCommunity } from '../../context/CommunityContext';
import { supabase } from '../../lib/supabase';
import { collectPlayedSingles, localTodayIso } from '../../utils/performance';
import { computeElo } from '../../utils/elo';
import { buildLocalComparisonRows } from '../../utils/leaderboard';
import type { CommunityLeaderboardEntry, PlayerSstzRankingsData } from '../../types/hub';
import { OfficialSstzRankingCard } from './OfficialSstzRankingCard';

type SourceTab = 'local' | 'cloud';
type LocalSort = 'elo' | 'wins' | 'winRate' | 'games';
type CloudSort = 'elo' | 'wins_month' | 'wins_30d' | 'rate30' | 'trainings' | 'sstz';

interface LeaderboardPanelProps {
  onOpenCommunity?: () => void;
  officialRankings?: PlayerSstzRankingsData | null;
  onOfficialLoaded?: (data: PlayerSstzRankingsData) => void;
}

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({
  onOpenCommunity,
  officialRankings,
  onOfficialLoaded,
}) => {
  const {
    activities,
    matches,
    ignoredMerges,
    eloSettings,
    sstzProfile,
    rivals,
    addRival,
    removeRival,
    leaderboardVisibility,
    setLeaderboardVisibility,
    leaderboardShareOfficial,
    setLeaderboardShareOfficial,
  } = useApp();

  const community = useCommunity();
  const [sourceTab, setSourceTab] = useState<SourceTab>('local');
  const [localSort, setLocalSort] = useState<LocalSort>('elo');
  const [cloudSort, setCloudSort] = useState<CloudSort>('elo');

  // Local pool
  const played = useMemo(
    () => collectPlayedSingles(activities, matches, ignoredMerges),
    [activities, matches, ignoredMerges],
  );
  const myName = sstzProfile?.name || community.profile?.display_name || 'Ja';
  const localRows = useMemo(
    () =>
      buildLocalComparisonRows(played, {
        meName: myName,
        myClub: sstzProfile?.clubName || community.profile?.club || '',
        initialElo: eloSettings.initialElo,
        kFactor: eloSettings.kFactor,
        excludeWalkovers: !eloSettings.includeWalkovers,
        activities,
        rivals,
      }),
    [played, myName, sstzProfile?.clubName, community.profile?.club, eloSettings, activities, rivals],
  );

  const sortedLocal = useMemo(() => {
    return [...localRows].sort((a, b) => {
      switch (localSort) {
        case 'games':
          return b.poolGames - a.poolGames || (b.elo ?? -1) - (a.elo ?? -1);
        case 'winRate':
          return (b.poolWinRate ?? -1) - (a.poolWinRate ?? -1) || (b.elo ?? -1) - (a.elo ?? -1);
        case 'wins':
          return b.poolWins - a.poolWins || (b.elo ?? -1) - (a.elo ?? -1);
        default:
          return (b.elo ?? -1) - (a.elo ?? -1);
      }
    });
  }, [localRows, localSort]);

  const [rivalName, setRivalName] = useState('');
  const [rivalMsg, setRivalMsg] = useState('');

  // Cloud leaderboard (whitelist aggregates via RPC; public rows readable by anon too).
  const [cloudRows, setCloudRows] = useState<CommunityLeaderboardEntry[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudMsg, setCloudMsg] = useState('');
  const [cloudErr, setCloudErr] = useState('');

  const loadCloud = useCallback(async () => {
    if (!supabase) {
      setCloudErr('Komunitná služba je teraz nedostupná.');
      return;
    }
    setCloudLoading(true);
    setCloudErr('');
    try {
      const { data, error } = await supabase.rpc('get_player_leaderboard');
      if (error) throw new Error(error.message);
      setCloudRows((Array.isArray(data) ? data : []) as unknown as CommunityLeaderboardEntry[]);
    } catch (err) {
      setCloudErr(err instanceof Error ? err.message : 'Rebríček sa nepodarilo načítať.');
    } finally {
      setCloudLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sourceTab === 'cloud') void loadCloud();
  }, [sourceTab, loadCloud]);

  const myElo = useMemo(
    () => computeElo(played, { ...eloSettings, scope: 'all', includeWalkovers: false }).current,
    [played, eloSettings],
  );

  const publishMyMetrics = async () => {
    if (!supabase || !community.user) return;
    setCloudLoading(true);
    setCloudMsg('');
    setCloudErr('');
    try {
      const meRow = localRows.find((r) => r.isMe)!;
      // Summaries computed by summarizePeriod inside buildLocalComparisonRows.
      const payload = {
        elo: meRow.poolGames > 0 ? meRow.elo ?? myElo : myElo,
        elo_games: meRow.poolGames,
        wins_month: meRow.monthWins ?? 0,
        played_month: meRow.monthPlayed ?? 0,
        wins_30d: meRow.thirtyWins ?? 0,
        played_30d: meRow.thirtyPlayed ?? 0,
        wins_season: meRow.seasonWins ?? 0,
        played_season: meRow.seasonPlayed ?? 0,
        trainings_month: meRow.monthTrainings ?? 0,
        trainings_30d: meRow.thirtyTrainings ?? 0,
        minutes_month: meRow.monthMinutes ?? 0,
        minutes_30d: meRow.thirtyMinutes ?? 0,
        ...(leaderboardShareOfficial && officialRankings?.rankings?.length
          ? {
              sstz_points: officialRankings.rankings.find((r) => r.points != null)?.points ?? null,
              sstz_position: officialRankings.rankings.find((r) => r.position != null)?.position ?? null,
              sstz_category: officialRankings.rankings[0]?.category || '',
              sstz_checked_at: officialRankings.checkedAt,
            }
          : { sstz_points: null, sstz_position: null, sstz_category: '', sstz_checked_at: null }),
      };
      const { error } = await supabase.rpc('upsert_leaderboard_metrics', {
        metrics: payload,
        share_visibility: leaderboardVisibility,
      });
      if (error) throw new Error(error.message);
      setCloudMsg(
        leaderboardVisibility === 'private'
          ? 'Tvoje hodnoty sú uložené len pre teba (nikomu sa nezobrazujú).'
          : leaderboardVisibility === 'friends'
            ? 'Tvoje súhrnné štatistiky sú zdieľané s priateľmi.'
            : 'Tvoje súhrnné štatistiky sú zdieľané v komunite.',
      );
      await loadCloud();
    } catch (err) {
      setCloudErr(err instanceof Error ? err.message : 'Odoslanie hodnôt zlyhalo.');
    } finally {
      setCloudLoading(false);
    }
  };

  // Compute accurate training 30d fields for payload (training_30d and minutes_30d) via local helper.
  const cloudSorted = useMemo(() => {
    const val = (r: CommunityLeaderboardEntry): number => {
      switch (cloudSort) {
        case 'wins_month': return r.wins_month;
        case 'wins_30d': return r.wins_30d;
        case 'rate30': return r.played_30d > 0 ? Math.round((100 * r.wins_30d) / r.played_30d) : -1;
        case 'trainings': return r.trainings_30d;
        case 'sstz': return r.sstz_points ?? -1;
        default: return r.elo;
      }
    };
    return [...cloudRows].sort((a, b) => val(b) - val(a));
  }, [cloudRows, cloudSort]);

  return (
    <div className="hub-stack">
      <section className="glass-panel hub-card">
        <div className="hub-section-head">
          <div>
            <span className="eyebrow">POROVNANIE HRÁČOV</span>
            <h2><Trophy size={22} /> Rebríček hráčov</h2>
          </div>
          {onOpenCommunity && (
            <button type="button" className="btn-secondary hub-btn-small" onClick={onOpenCommunity}>
              Klubový rebríček a priatelia <ExternalLink size={13} />
            </button>
          )}
        </div>
        <p className="hub-muted-text">
          Prepája tvoje reálne výsledky z denníka a SSTZ so súpermi, priateľmi a komunitou. Do verejného alebo priateľského rebríčka sa odovzdávajú <strong>iba súhrnné počty</strong> — nikdy fotky, poznámky ani súkromné záznamy.
        </p>
        <div className="hub-pill-tabs" role="tablist" aria-label="Typ rebríčka">
          <button type="button" role="tab" aria-selected={sourceTab === 'local'} className={sourceTab === 'local' ? 'is-active' : ''} onClick={() => setSourceTab('local')}>
            <Trophy size={15} /> Ja a moji súperi (lokálne)
          </button>
          <button type="button" role="tab" aria-selected={sourceTab === 'cloud'} className={sourceTab === 'cloud' ? 'is-active' : ''} onClick={() => setSourceTab('cloud')}>
            <Users size={15} /> Priatelia a komunita
          </button>
        </div>
      </section>

      {sourceTab === 'local' ? (
        <>
          <section className="glass-panel hub-card">
            <div className="hub-section-head">
              <div>
                <h3>Lokálne porovnanie z tvojej databáze zápasov</h3>
                <p className="hub-muted-text">
                  Funguje aj bez prihlásenia. ELO hráčov sa prepočítava v spoločnej tabuľke zo spoločných duelov (žiadne body sa nevymýšľajú).
                </p>
              </div>
              <select value={localSort} onChange={(e) => setLocalSort(e.target.value as LocalSort)} aria-label="Zoradiť rebríček podľa">
                <option value="elo">Podľa orientačného ELO</option>
                <option value="wins">Podľa počtu výhier</option>
                <option value="winRate">Podľa úspešnosti</option>
                <option value="games">Podľa počtu zápasov</option>
              </select>
            </div>

            {localRows.filter((r) => !r.isMe && r.poolGames > 0).length === 0 ? (
              <p className="hub-muted-text">Zatiaľ nemáš v denníku odohrané duely proti známym súperom. Hneď ako zapíšeš prvý zápas, objaví sa tu tabuľka.</p>
            ) : null}

            <div className="hub-table-wrap">
              <table className="hub-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Hráč</th>
                    <th>Orient. ELO*</th>
                    <th>Zápasy</th>
                    <th>V – P</th>
                    <th>Úspešnosť</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sortedLocal.map((row, idx) => (
                    <tr key={row.id} className={row.isMe ? 'hub-row-me' : undefined}>
                      <td><b>{idx + 1}</b></td>
                      <td>
                        <strong>{row.isMe ? `${row.name} (ja)` : row.name}</strong>
                        {row.club ? <small className="hub-block-muted">{row.club}</small> : null}
                        {row.poolGames === 0 && row.note ? <small className="hub-block-muted">{row.note}</small> : null}
                      </td>
                      <td>{row.elo != null ? <b>{row.elo}</b> : <span className="hub-muted-text">–</span>}</td>
                      <td>{row.poolGames}</td>
                      <td>{row.poolWins} – {row.poolLosses}</td>
                      <td>{row.poolWinRate != null ? `${row.poolWinRate} %` : '–'}</td>
                      <td>
                        {!row.isMe && row.id.startsWith('rival:') && (
                          <button type="button" className="btn-secondary hub-btn-xs" onClick={() => removeRival(row.id.slice(6))}>Odstrániť</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hub-muted-text hub-small-note hub-top-gap">
              * <strong>Orientačné ELO SpinTrack — nie oficiálny rebríček SSTZ.</strong> Pre mňa sú zápasy/výhry moje výsledky; pre súperov v tabuľke sú uvádzané výsledky z ich duelov <strong>proti mne</strong> (preto súperove výhry sú moje prehry a úspešnosť súpera je jeho bilancia so mnou). Hráč bez zaznamenaných duelov má „–“, nie odhadovanú hodnotu.
            </p>

            <div className="hub-sstz-connect hub-top-gap">
              <strong><UserPlus size={16} /> Sledovať ďalšieho hráča v tomto porovnaní</strong>
              <form
                className="hub-inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = rivalName.trim();
                  if (!clean) return;
                  addRival(clean);
                  setRivalName('');
                  setRivalMsg(`${clean} bol pridaný medzi sledovaných hráčov (zobrazuje sa, kým nemá spoločné zápasy alebo ho neodstrániš).`);
                }}
              >
                <input value={rivalName} onChange={(e) => setRivalName(e.target.value)} placeholder="Meno hráča, ktorého chceš sledovať" aria-label="Meno sledovaného hráča" />
                <button type="submit" className="btn-secondary">Pridať hráča</button>
              </form>
              {rivalMsg && <p className="hub-muted-text hub-small-note">{rivalMsg}</p>}
            </div>
          </section>

          <OfficialSstzRankingCard compact onLoaded={onOfficialLoaded} loadedData={officialRankings} />
        </>
      ) : (
        <>
          <section className="glass-panel hub-card">
            <div className="hub-section-head">
              <div>
                <h3><Globe2 size={18} /> Zdieľanie mojich výsledkov s ostatnými</h3>
                <p className="hub-muted-text">
                  {community.user
                    ? 'Prihlásený používateľ: rozhodni sa, komu sa majú ukazovať tvoje súhrnné čísla (orientačné ELO, výhry a tréningy za 30 dní/mesiac/sezónu).'
                    : 'Nie si prihlásený — nižšie môžeš prehliadať verejný rebríček komunity. Pre zdieľanie vlastných čísel s priateľmi sa prihlás.'}
                </p>
              </div>
            </div>

            {community.user ? (
              <div className="hub-form-grid">
                <label>
                  Viditeľnosť môjho záznamu
                  <select value={leaderboardVisibility} onChange={(e) => setLeaderboardVisibility(e.target.value as 'private' | 'friends' | 'community')}>
                    <option value="private">Iba ja (súkromné, nikomu nezverejňovať)</option>
                    <option value="friends">Moji priatelia</option>
                    <option value="community">Všetci v komunite (aj neprihlásení)</option>
                  </select>
                </label>
                <label className="hub-check-label">
                  <input
                    type="checkbox"
                    checked={leaderboardShareOfficial}
                    onChange={(e) => setLeaderboardShareOfficial(e.target.checked)}
                  />
                  Pripojiť aj moje načítané oficiálne body SSTZ (len ak boli načítané zo sstz.sk)
                </label>
                <div className="hub-span-2 hub-actions-row">
                  <button type="button" className="btn-primary" onClick={publishMyMetrics} disabled={cloudLoading}>
                    <Send size={15} /> {cloudLoading ? 'Odosielam…' : 'Odoslať / aktualizovať môj záznam'}
                  </button>
                </div>
              </div>
            ) : (
              onOpenCommunity && (
                <button type="button" className="btn-primary" onClick={onOpenCommunity}>
                  Prihlásiť sa / Komunita
                </button>
              )
            )}
            {cloudMsg && <p className="hub-muted-text hub-top-gap">{cloudMsg}</p>}
            {community.friends.length > 0 && (
              <p className="hub-muted-text hub-small-note hub-top-gap">
                Máš {community.friends.length} priateľov v komunite. V tomto rebríčku sa priateľ objaví, keď si nastaví zdieľanie „Moji priatelia“ alebo „Komunita“ (súkromie každého sa rešpektuje — nepozeráme sa do jeho nezdieľaného denníka).
              </p>
            )}
          </section>

          <section className="glass-panel hub-card">
            <div className="hub-section-head">
              <h3>Rebríček priateľov a komunity</h3>
              <div className="hub-inline-meta">
                <select value={cloudSort} onChange={(e) => setCloudSort(e.target.value as CloudSort)} aria-label="Metrika poradia komunitného rebríčka">
                  <option value="elo">Orientačné ELO SpinTrack*</option>
                  <option value="wins_30d">Výhry za 30 dní</option>
                  <option value="rate30">Úspešnosť za 30 dní (%)</option>
                  <option value="trainings">Počet tréningov (30 dní)</option>
                  <option value="wins_month">Výhry za mesiac</option>
                  <option value="sstz">Oficiálne body SSTZ (len zverejnené)</option>
                </select>
                <button type="button" className="btn-secondary hub-btn-small" onClick={loadCloud} disabled={cloudLoading}>
                  <RefreshCw size={14} className={cloudLoading ? 'spin' : ''} /> Obnoviť
                </button>
              </div>
            </div>
            {cloudErr && <div className="hub-warning-box">{cloudErr}</div>}
            {cloudSorted.length === 0 && !cloudLoading && !cloudErr ? (
              <p className="hub-muted-text">Zatiaľ nikto z dostupných hráčov nezverejnil svoje štatistiky do tohto rebríčka. Môžeš byť prvý tlačidlom vyššie.</p>
            ) : (
              <div className="hub-table-wrap">
                <table className="hub-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Hráč</th>
                      <th>Orient. ELO*</th>
                      <th>Výhry (30 dní)</th>
                      <th>Úspešnosť (30 dní)</th>
                      <th>Tréningy (30 dní)</th>
                      {cloudSort === 'sstz' && <th>Body SSTZ</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {cloudSorted.map((r, idx) => {
                      const rate30 = r.played_30d > 0 ? `${Math.round((100 * r.wins_30d) / r.played_30d)} %` : '–';
                      return (
                        <tr key={r.owner_id} className={community.user?.id === r.owner_id ? 'hub-row-me' : undefined}>
                          <td><b>{idx + 1}</b></td>
                          <td>
                            <strong>{r.display_name || r.author?.display_name || 'Hráč'}{community.user?.id === r.owner_id ? ' (ja)' : ''}</strong>
                            <small className="hub-block-muted">
                              {r.club || r.author?.club || ''}{r.visibility === 'community' ? ' · komunita' : r.visibility === 'friends' ? ' · priatelia' : ' · iba ja'}
                            </small>
                          </td>
                          <td><b>{r.elo}</b></td>
                          <td>{r.wins_30d} / {r.played_30d}</td>
                          <td>{rate30}</td>
                          <td>{r.trainings_30d}</td>
                          {cloudSort === 'sstz' && <td>{r.sstz_points != null ? `${r.sstz_points} bodov${r.sstz_position != null ? ` (#${r.sstz_position})` : ''}` : '–'}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="hub-muted-text hub-small-note hub-top-gap">
              * Slupec ELO v tomto zozname pochádza od hráčov, ktorí zvolili jeho zdieľanie (orientačný model SpinTrack, nie oficiálny rebríček SSTZ). Tlačidlo „Klubový rebríček a priatelia“ otvorí Komunitu → Kluby → Rebríček, ktorý počíta výhry výlučne z aktivít, ktoré si s klubom zdieľal.
            </p>
          </section>
          <div className="hub-muted-text hub-small-note"><Info size={13} /> Zdieľané hodnoty aktualizuj po väčšom počte nových zápasov tlačidlom „Odoslať / aktualizovať môj záznam“. Aktuálny dátum: {localTodayIso()}</div>
        </>
      )}
    </div>
  );
};
