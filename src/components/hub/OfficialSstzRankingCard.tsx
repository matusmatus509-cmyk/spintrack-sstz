import React, { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, Search, ShieldCheck, AlertCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { PlayerSstzRankingsData } from '../../types/hub';
import { fetchOfficialSstzRankings } from '../../utils/sstzRankingsApi';

interface SstzSearchHit {
  id: string;
  name: string;
  clubName?: string;
  url?: string;
}

interface Props {
  registryId?: string; // sstz.sk numeric ID (NOT stolnytenis.info league ID!)
  onRegistryIdChange?: (id: string) => void;
  onLoaded?: (data: PlayerSstzRankingsData) => void;
  loadedData?: PlayerSstzRankingsData | null;
  autoLoad?: boolean;
  compact?: boolean;
}

export const OfficialSstzRankingCard: React.FC<Props> = ({
  registryId: explicitRegistryId,
  onRegistryIdChange,
  onLoaded,
  loadedData = null,
  autoLoad = false,
  compact = false,
}) => {
  const {
    playerRegistryId,
    setPlayerRegistryId,
    tournamentProfile,
    sstzProfile,
  } = useApp();
  const effectiveId =
    explicitRegistryId !== undefined
      ? explicitRegistryId
      : playerRegistryId || tournamentProfile?.id || '';

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<PlayerSstzRankingsData | null>(loadedData);

  const [query, setQuery] = useState(sstzProfile?.name || '');
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<SstzSearchHit[]>([]);
  const [searchErr, setSearchErr] = useState('');

  useEffect(() => {
    if (loadedData) setData(loadedData);
  }, [loadedData]);

  useEffect(() => {
    if (!autoLoad || !effectiveId) return;
    void load(effectiveId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveId]);

  const load = async (targetId: string) => {
    const id = String(targetId || '').trim();
    if (!/^\d+$/.test(id)) {
      setError('Pre oficiálny rebríček je potrebné registračné ID zo sstz.sk.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await fetchOfficialSstzRankings(id);
      setData(result);
      onLoaded?.(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Oficiálny rebríček sa nepodarilo načítať.');
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async () => {
    const q = query.trim();
    if (q.length < 2) {
      setSearchErr('Zadaj aspoň 2 písmená mena.');
      return;
    }
    setSearching(true);
    setSearchErr('');
    setHits([]);
    try {
      const res = await fetch(`/api/sstz/tournaments/search?q=${encodeURIComponent(q)}`);
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Vyhľadávanie na sstz.sk teraz nefunguje.');
      const list = Array.isArray(body?.players) ? body.players : [];
      setHits(list.slice(0, 25));
      if (!list.length) setSearchErr('Na sstz.sk sa pod týmto menom nenašiel hráč.');
    } catch (err) {
      setSearchErr(err instanceof Error ? err.message : 'Vyhľadávanie na sstz.sk zlyhalo.');
    } finally {
      setSearching(false);
    }
  };

  const hasLiveRows = Boolean(data && data.rankings.length > 0);

  return (
    <section className={`glass-panel hub-official-card${compact ? ' is-compact' : ''}`}>
      <div className="hub-section-head">
        <div>
          <span className="eyebrow">OFICIÁLNY PORTÁL SSTZ</span>
          <h3>
            <ShieldCheck size={19} /> Oficiálne rebríčky SSTZ (sstz.sk)
          </h3>
        </div>
        <a
          className="btn-secondary hub-btn-small"
          href={data?.rankingsUrl || (effectiveId ? `https://www.sstz.sk/hraci/${effectiveId}/rebricky` : 'https://www.sstz.sk/hraci')}
          target="_blank"
          rel="noopener noreferrer"
        >
          sstz.sk <ExternalLink size={13} />
        </a>
      </div>

      {!effectiveId ? (
        <div className="hub-sstz-connect">
          <p className="hub-muted-text">
            SSTZ používa dve rôzne ID hráča: číslo v lige na <strong>stolnytenis.info</strong>
            {sstzProfile ? ` (tvoje ligové ID: ${sstzProfile.id})` : ''} a registračné ID na <strong>www.sstz.sk</strong>.
            Oficiálny rebríček načítavame len zo stránky na <code>sstz.sk/hraci/…/rebricky</code>.
          </p>
          <div className="hub-inline-form">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runSearch();
                }
              }}
              placeholder="Meno a priezvisko na sstz.sk (napr. Ján Novák)"
              aria-label="Vyhľadať hráča na sstz.sk"
            />
            <button type="button" className="btn-secondary" onClick={runSearch} disabled={searching}>
              <Search size={15} /> {searching ? 'Hľadám…' : 'Nájsť na sstz.sk'}
            </button>
          </div>
          {searchErr && <p className="hub-notice">{searchErr}</p>}
          {hits.length > 0 && (
            <div className="hub-search-results">
              {hits.map((hit) => (
                <button
                  type="button"
                  key={hit.id}
                  className="hub-search-hit"
                  onClick={() => {
                    if (onRegistryIdChange) onRegistryIdChange(String(hit.id));
                    else setPlayerRegistryId(String(hit.id));
                    setHits([]);
                    void load(String(hit.id));
                  }}
                >
                  <strong>{hit.name}</strong>
                  <small>
                    sstz.sk ID #{hit.id}
                    {hit.clubName ? ` · ${hit.clubName}` : ''}
                  </small>
                </button>
              ))}
            </div>
          )}
          {tournamentProfile?.id && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                if (onRegistryIdChange) onRegistryIdChange(String(tournamentProfile.id));
                else setPlayerRegistryId(String(tournamentProfile.id));
                void load(String(tournamentProfile.id));
              }}
            >
              Použiť turnajové registračné ID zo sstz.sk ({tournamentProfile.id})
            </button>
          )}
        </div>
      ) : (
        <div className="hub-inline-meta">
          <span className="hub-muted-text">
            Registračné ID na sstz.sk: <strong>#{effectiveId}</strong>
            {data?.name ? ` · ${data.name}` : ''}
          </span>
          <button type="button" className="btn-secondary hub-btn-small" onClick={() => load(effectiveId)} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : undefined} /> {loading ? 'Načítavam…' : data ? 'Obnoviť' : 'Načítať z sstz.sk'}
          </button>
        </div>
      )}

      {error && (
        <div className="hub-warning-box" role="alert">
          <AlertCircle size={17} />
          <div>
            <p>{error}</p>
            <small>Nezobrazujeme odhadnuté ani vymyslené body. Skús to neskôr alebo otvoriť profil priamo na sstz.sk.</small>
          </div>
        </div>
      )}

      {data && effectiveId === data.id && (
        <div className="hub-official-result">
          {hasLiveRows ? (
            <ul className="hub-clean-list">
              {data.rankings.map((r, idx) => (
                <li key={`${r.category}-${idx}`} className="hub-rank-line">
                  <div>
                    <strong>{r.category}</strong>
                    <small className="hub-muted-text">Oficiálne poradie z webu SSTZ</small>
                  </div>
                  <div className="hub-rank-numbers">
                    <b>{r.position != null ? `#${r.position}` : '–'}</b>
                    <span>{r.points != null ? `${r.points} bodov` : ''}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hub-muted-text">
              Stránka na sstz.sk sa načítala, ale v rozpoznanej tabuľke nie sú číselné body/poradie.
              Použi odkaz vyššie a skontroluj profil priamo na sstz.sk.
            </p>
          )}
          <p className="hub-source-note">
            Zdroj: <a href={data.rankingsUrl} target="_blank" rel="noopener noreferrer">{data.rankingsUrl}</a>
            {' · '}Kontrolované: {new Date(data.checkedAt).toLocaleString('sk-SK')}
          </p>
        </div>
      )}
    </section>
  );
};
