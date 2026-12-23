import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  ExternalLink,
  Filter,
  Loader2,
  Search,
  ShieldCheck,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import type { SstzPlayerChoice } from '../utils/sstzAccountImport.ts';
import {
  exactAgeFromBirthDate,
  filterOpponentMatches,
  leagueStatsForKind,
  loadSstzOpponentData,
  searchSstzOpponentChoices,
  summarizeOpponentMatches,
  type OpponentMatchFilter,
  type SstzOpponentData,
  type SstzOpponentMatch,
} from '../utils/sstzOpponent.ts';

const choiceKey = (choice: SstzPlayerChoice) =>
  choice.registryId ? `registry-${choice.registryId}` : `league-${choice.leagueId || choice.name}`;

const formatDate = (value: string) => {
  const match = String(value || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (match) return `${match[1]}.${match[2]}.${match[3]}`;
  const iso = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${Number(iso[3])}.${Number(iso[2])}.${iso[1]}` : value || 'Dátum neznámy';
};

const readJson = async (url: string, signal: AbortSignal) => {
  const response = await fetch(url, { signal, cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error || `SSTZ neodpovedalo (HTTP ${response.status}).`);
  }
  return body;
};

const PerformanceCard: React.FC<{
  title: string;
  stats: { played: number; won: number; lost: number; winRate: number | null };
  note: string;
}> = ({ title, stats, note }) => (
  <div className="hub-stat-tile">
    <span>{title}</span>
    <strong>{stats.winRate == null ? '–' : `${stats.winRate} %`}</strong>
    <small>
      {stats.won} V · {stats.lost} P · {stats.played} zápasov
      <br />
      {note}
    </small>
  </div>
);

const MatchRow: React.FC<{ match: SstzOpponentMatch }> = ({ match }) => (
  <div className="hub-history-row">
    <span className={`hub-result-badge ${match.result === 'WIN' ? 'win' : 'loss'}`}>
      {match.result === 'WIN' ? 'V' : 'P'}
    </span>
    <div className="hub-grow">
      <strong>{match.opponent}</strong>
      <small className="hub-muted-text">
        {formatDate(match.date)} · {match.competition}
        {match.round ? ` · ${match.round}` : ''}
        {match.season ? ` · ${match.season}` : ''}
        <br />
        {match.source === 'league' ? 'Liga stolnytenis.info' : 'Turnaj sstz.sk'}
        {match.kind === 'doubles' ? ' · štvorhra' : ' · dvojhra'}
        {match.partner ? ` · spoluhráč: ${match.partner}` : ''}
        {match.isWalkover ? ' · kontumácia' : ''}
      </small>
    </div>
    <div className="hub-history-right">
      <b className={match.result === 'WIN' ? 'hub-text-pos' : 'hub-text-neg'}>{match.score}</b>
      <small className="hub-muted-text">{match.result === 'WIN' ? 'výhra' : 'prehra'}</small>
    </div>
  </div>
);

/**
 * Public SSTZ lookup for another player. It deliberately does not use the local diary or any
 * estimated rating: every number comes from the official rankings or the selected SSTZ profile.
 */
export const SstzOpponentLookup: React.FC = () => {
  const [query, setQuery] = useState('');
  const [choices, setChoices] = useState<SstzPlayerChoice[]>([]);
  const [leagueSelections, setLeagueSelections] = useState<Record<string, string>>({});
  const [searchWarnings, setSearchWarnings] = useState<string[]>([]);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [selectedChoice, setSelectedChoice] = useState<SstzPlayerChoice | null>(null);
  const [data, setData] = useState<SstzOpponentData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<OpponentMatchFilter>('all');
  const [showAllMatches, setShowAllMatches] = useState(false);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  const beginRequest = () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    return controller;
  };

  const runSearch = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (query.trim().length < 2) {
      setError('Zadaj aspoň 2 písmená mena súpera.');
      return;
    }
    const controller = beginRequest();
    setLoading(false);
    setSearching(true);
    setError('');
    setSelectedChoice(null);
    setData(null);
    setSearched(false);
    try {
      const result = await searchSstzOpponentChoices(query, (url) =>
        readJson(url, controller.signal),
      );
      if (controller.signal.aborted) return;
      setChoices(result.choices);
      setSearchWarnings(result.warnings);
      setSearched(true);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setChoices([]);
      setSearchWarnings([]);
      setSearched(true);
      setError(cause instanceof Error ? cause.message : 'Vyhľadávanie súpera zlyhalo.');
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  };

  const selectChoice = async (choice: SstzPlayerChoice) => {
    const key = choiceKey(choice);
    const leagueId = choice.leagueId || leagueSelections[key] || '';
    if (choice.leagueCandidates?.length && !leagueId) {
      setError('Najprv vyber správny ligový profil menovca.');
      return;
    }
    const effectiveChoice: SstzPlayerChoice = { ...choice, leagueId: leagueId || undefined };
    const controller = beginRequest();
    setSearching(false);
    setSelectedChoice(effectiveChoice);
    setData(null);
    setLoading(true);
    setError('');
    setShowAllMatches(false);
    try {
      const result = await loadSstzOpponentData(effectiveChoice, (url) =>
        readJson(url, controller.signal),
      );
      if (controller.signal.aborted) return;
      setData(result);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Profil súpera sa nepodarilo načítať.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const filteredMatches = useMemo(
    () => filterOpponentMatches(data?.matches || [], filter),
    [data, filter],
  );
  const visibleMatches = showAllMatches ? filteredMatches : filteredMatches.slice(0, 10);
  const tournamentStats = (kind: 'singles' | 'doubles') =>
    summarizeOpponentMatches(
      (data?.matches || []).filter(
        (match) => match.source === 'tournament' && match.kind === kind,
      ),
    );
  const leagueSingles = data?.league ? leagueStatsForKind(data.league, 'singles') : null;
  const leagueDoubles = data?.league ? leagueStatsForKind(data.league, 'doubles') : null;
  const tournamentSingles = tournamentStats('singles');
  const tournamentDoubles = tournamentStats('doubles');
  const birthYear = data?.rankings?.birthYear;
  const birthDate = data?.rankings?.birthDate;
  const age = exactAgeFromBirthDate(birthDate);
  const displayName =
    data?.rankings?.name || data?.league?.name || data?.tournaments?.name || selectedChoice?.name || '';
  const displayClub =
    data?.rankings?.clubName || data?.league?.clubName || data?.tournaments?.clubName || selectedChoice?.clubName || '';

  return (
    <section className="glass-panel hub-card" aria-labelledby="sstz-opponent-lookup-title">
      <div className="hub-section-head">
        <div>
          <span className="eyebrow">OFICIÁLNE DÁTA SSTZ</span>
          <h2 id="sstz-opponent-lookup-title"><UserCheck size={22} /> Overiť súpera</h2>
        </div>
        {data && (
          <button
            type="button"
            className="btn-secondary hub-btn-small"
            onClick={() => {
              requestRef.current?.abort();
              setLoading(false);
              setSearching(false);
              setData(null);
              setSelectedChoice(null);
              setError('');
              setShowAllMatches(false);
            }}
          >
            <X size={14} /> Zrušiť výber
          </button>
        )}
      </div>
      <p className="hub-muted-text">
        Zadaj meno a priezvisko hráča. Zobrazíme len oficiálne rebríčky, ligové úspešnosti a zápasy,
        ktoré SSTZ skutočne zverejnilo. Pri menovcoch si najprv vyber správny profil.
      </p>

      <form className="hub-inline-form" onSubmit={runSearch}>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Meno a priezvisko na SSTZ"
          aria-label="Meno súpera na SSTZ"
          autoComplete="off"
        />
        <button type="submit" className="btn-secondary" disabled={searching || loading}>
          {searching ? <Loader2 size={15} className="spin" /> : <Search size={15} />}
          {searching ? 'Hľadám…' : 'Nájsť súpera'}
        </button>
      </form>

      {error && (
        <div className="hub-warning-box" role="alert">
          <AlertCircle size={17} />
          <div><p>{error}</p></div>
        </div>
      )}
      {searchWarnings.map((warning) => (
        <div className="hub-warning-box" role="status" key={warning}>
          <AlertCircle size={16} />
          <div><p>{warning}</p></div>
        </div>
      ))}
      {searching && <p className="hub-muted-text" role="status">Hľadám v registri SSTZ aj v ligách…</p>}
      {searched && !searching && !choices.length && !error && (
        <p className="hub-muted-text" role="status">
          Hráč sa nenašiel. Skús celé meno alebo priezvisko.
        </p>
      )}

      {!!choices.length && (
        <div className="hub-search-results" aria-label="Výsledky vyhľadávania súpera">
          {choices.slice(0, 30).map((choice) => {
            const key = choiceKey(choice);
            const leagueId = choice.leagueId || leagueSelections[key] || '';
            const needsLeagueChoice = Boolean(choice.leagueCandidates?.length);
            return (
              <article
                key={key}
                style={{
                  padding: 12,
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  background: 'var(--bg-card)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div>
                  <strong>{choice.name}</strong>
                  <small className="hub-block-muted">
                    {choice.clubName || 'Klub nie je uvedený'}
                  </small>
                  <small className="hub-block-muted">
                    {choice.registryId ? `Register SSTZ · ID ${choice.registryId}` : 'Register SSTZ sa nenašiel'}
                    {' · '}
                    {leagueId ? `Liga · ID ${leagueId}` : 'ligový profil sa nenašiel'}
                  </small>
                </div>
                {needsLeagueChoice && (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.8rem' }}>
                    Vyber ligový profil menovca:
                    <select
                      aria-label={`Ligový profil pre ${choice.name}`}
                      value={leagueId}
                      onChange={(event) =>
                        setLeagueSelections((previous) => ({ ...previous, [key]: event.target.value }))
                      }
                    >
                      <option value="">Vyber profil</option>
                      {choice.leagueCandidates?.map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.name} · ligové ID {player.id}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  className="btn-secondary hub-btn-small"
                  disabled={loading || searching || (needsLeagueChoice && !leagueId)}
                  onClick={() => void selectChoice(choice)}
                >
                  {loading && selectedChoice && choiceKey(selectedChoice) === key ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <UserCheck size={14} />
                  )}
                  Overiť súpera
                </button>
              </article>
            );
          })}
          {choices.length > 30 && (
            <p className="hub-muted-text hub-small-note">Zobrazených je prvých 30 výsledkov. Spresni vyhľadávanie celým menom.</p>
          )}
        </div>
      )}

      {loading && (
        <p className="hub-muted-text" role="status">
          Načítavam oficiálne rebríčky, ligové úspešnosti a dostupné zápasy…
        </p>
      )}

      {data && (
        <div className="hub-stack hub-top-gap">
          <section className="glass-panel hub-card" aria-label={`Profil ${displayName}`}>
            <div className="hub-section-head">
              <div>
                <span className="eyebrow">OVERENÝ PROFIL</span>
                <h3><ShieldCheck size={19} /> {displayName}</h3>
                <p className="hub-muted-text">{displayClub || 'Klub nie je uvedený'}</p>
              </div>
              <div className="hub-chip-row">
                {data.rankings && <span className="hub-chip">Register SSTZ · #{data.rankings.id}</span>}
                {data.league && <span className="hub-chip">Liga · #{data.league.id}</span>}
              </div>
            </div>
            <div className="hub-stat-grid">
              <div className="hub-stat-tile">
                <span>Vek podľa SSTZ</span>
                <strong>
                  {age == null
                    ? 'neznámy'
                    : `${age} ${age === 1 ? 'rok' : age >= 2 && age <= 4 ? 'roky' : 'rokov'}`}
                </strong>
                <small>
                  {age != null && birthDate
                    ? `Oficiálny dátum narodenia SSTZ: ${formatDate(birthDate)}.`
                    : birthDate
                      ? 'SSTZ uvádza neplatný dátum narodenia.'
                      : birthYear
                        ? `SSTZ uvádza rok narodenia ${birthYear}, ale nie presný dátum narodenia.`
                        : 'SSTZ neuvádza dostatočný údaj na určenie veku.'}
                </small>
              </div>
              <div className="hub-stat-tile">
                <span>Načítané zápasy</span>
                <strong>{data.matches.length}</strong>
                <small>Liga a turnaje z oficiálnych profilov</small>
              </div>
            </div>
            <div className="hub-inline-meta">
              {(selectedChoice?.registryId || data.rankings?.id) && (
                <a className="btn-secondary hub-btn-small" href={`https://www.sstz.sk/hraci/${selectedChoice?.registryId || data.rankings?.id}`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} /> Profil na sstz.sk
                </a>
              )}
              {data.league && (
                <a className="btn-secondary hub-btn-small" href={`https://www.stolnytenis.info/hrac/${data.league.id}`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} /> Ligový profil
                </a>
              )}
            </div>
          </section>

          <section className="glass-panel hub-card">
            <div className="hub-section-head">
              <div>
                <h3><Filter size={18} /> Úspešnosť a zápasy</h3>
                <p className="hub-muted-text">Vyber, čo chceš zobraziť. Filter platí pre úspešnosť aj posledné zápasy.</p>
              </div>
              <label className="hub-inline-select">
                <span className="hub-muted-text">Zobraziť</span>
                <select
                  aria-label="Filter zápasov súpera"
                  value={filter}
                  onChange={(event) => {
                    setFilter(event.target.value as OpponentMatchFilter);
                    setShowAllMatches(false);
                  }}
                >
                  <option value="all">Všetko</option>
                  <option value="singles">Iba dvojhry</option>
                  <option value="doubles">Iba štvorhry</option>
                </select>
              </label>
            </div>

            <div className="hub-stat-grid">
              {filter !== 'doubles' && leagueSingles && (
                <PerformanceCard title="Liga · dvojhry" stats={leagueSingles} note="Oficiálny súhrn ligového profilu" />
              )}
              {filter !== 'doubles' && !leagueSingles && tournamentSingles.played > 0 && (
                <PerformanceCard title="Turnaje · dvojhry" stats={tournamentSingles} note="Z načítaných turnajových výsledkov" />
              )}
              {filter !== 'singles' && leagueDoubles && (
                <PerformanceCard title="Liga · štvorhry" stats={leagueDoubles} note="Oficiálny súhrn ligového profilu" />
              )}
              {filter !== 'singles' && !leagueDoubles && tournamentDoubles.played > 0 && (
                <PerformanceCard title="Turnaje · štvorhry" stats={tournamentDoubles} note="Z načítaných turnajových výsledkov" />
              )}
            </div>
            {!leagueSingles && !leagueDoubles && tournamentSingles.played === 0 && tournamentDoubles.played === 0 && (
              <p className="hub-muted-text">Pre vybraný filter nie sú dostupné žiadne overené úspešnosti.</p>
            )}

            {data.rankings && (
              <div>
                <h4 className="hub-subsection-title"><Trophy size={17} /> Oficiálne rebríčky SSTZ</h4>
                {data.rankings.rankings.length ? (
                  <ul className="hub-clean-list">
                    {data.rankings.rankings.map((ranking, index) => (
                      <li className="hub-rank-line" key={`${ranking.category}-${index}`}>
                        <div>
                          <strong>{ranking.category}</strong>
                          <small className="hub-muted-text">Oficiálne poradie z webu SSTZ</small>
                        </div>
                        <div className="hub-rank-numbers">
                          <b>{ranking.position != null ? `#${ranking.position}` : '–'}</b>
                          <span>{ranking.points != null ? `${ranking.points} bodov` : ''}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="hub-muted-text">Stránka sa načítala, ale SSTZ neuvádza číselné body ani poradie.</p>
                )}
                <p className="hub-source-note">
                  Zdroj: <a href={data.rankings.rankingsUrl} target="_blank" rel="noopener noreferrer">{data.rankings.rankingsUrl}</a>
                  {' · '}Kontrolované: {new Date(data.rankings.checkedAt).toLocaleString('sk-SK')}
                </p>
              </div>
            )}

            <div>
              <div className="hub-section-head">
                <h4 className="hub-subsection-title"><CalendarDays size={17} /> Posledné zápasy</h4>
                <span className="hub-muted-text">{filteredMatches.length} záznamov</span>
              </div>
              {visibleMatches.length ? (
                <div className="hub-list-stack">
                  {visibleMatches.map((match) => <MatchRow key={match.id} match={match} />)}
                </div>
              ) : (
                <p className="hub-muted-text">
                  Pre tento filter sa nenašli žiadne dostupné zápasy. Skús zmeniť výber „Všetko“.
                </p>
              )}
              {filteredMatches.length > 10 && (
                <button type="button" className="btn-secondary" onClick={() => setShowAllMatches((value) => !value)}>
                  {showAllMatches ? 'Zobraziť menej' : `Zobraziť všetkých ${filteredMatches.length} zápasov`}
                </button>
              )}
            </div>
          </section>

          {data.warnings.map((warning) => (
            <div className="hub-warning-box" role="status" key={warning}>
              <AlertCircle size={16} />
              <div><p>{warning}</p></div>
            </div>
          ))}
          {!data.rankings && !data.league && !data.tournaments && (
            <p className="hub-warning-box" role="alert">
              Nepodarilo sa načítať žiadne overené dáta tohto hráča. Skús to neskôr alebo otvoriť profil priamo na SSTZ.
            </p>
          )}
        </div>
      )}
    </section>
  );
};
