import React, { useMemo, useState } from 'react';
import { BarChart3, Info, TrendingUp, TrendingDown } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { EloScope } from '../../types/hub';
import { collectPlayedSingles, localTodayIso, monthBounds, shiftMonth, seasonBounds, currentSeasonLabel, seasonLabel, addDaysIso, daysInclusive } from '../../utils/performance';
import { summarizePeriod } from '../../utils/performance';
import { computeElo, eloDeltaBetween, ELO_SCOPE_LABELS, filterEloMatches } from '../../utils/elo';

type PresetKey = 'thisMonth' | 'lastMonth' | 'last30' | 'season' | 'lastSeason' | 'all' | 'custom';

interface Range {
  from: string;
  to: string;
  label: string;
}

const fmtD = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '');

export const ComparisonPanel: React.FC = () => {
  const { activities, matches, doublesMatches, ignoredMerges, eloSettings, updateEloSettings } = useApp();

  const today = localTodayIso();
  const curYm = today.slice(0, 7);
  const prevYm = shiftMonth(curYm, -1);
  const curSeasonLabel = currentSeasonLabel();

  const rangeForPreset = (key: PresetKey): Range => {
    switch (key) {
      case 'thisMonth': {
        const b = monthBounds(curYm);
        return { ...b, label: `Aktuálny mesiac (${curYm})` };
      }
      case 'lastMonth': {
        const b = monthBounds(prevYm);
        return { ...b, label: `Minulý mesiac (${prevYm})` };
      }
      case 'last30':
        return { from: addDaysIso(today, -29), to: today, label: 'Posledných 30 dní' };
      case 'season':
        return { ...seasonBounds(curSeasonLabel), label: `Sezóna ${curSeasonLabel} (júl–jún)` };
      case 'lastSeason': {
        const startYear = Number(curSeasonLabel.slice(0, 4)) - 1;
        const lbl = seasonLabel(startYear);
        return { ...seasonBounds(lbl), label: `Minulá sezóna ${lbl}` };
      }
      case 'all':
        return { from: '2015-01-01', to: today, label: 'Celá história záznamov' };
      default:
        return { from: monthBounds(prevYm).from, to: today, label: 'Vlastné obdobie' };
    }
  };

  const [presetA, setPresetA] = useState<PresetKey>('thisMonth');
  const [presetB, setPresetB] = useState<PresetKey>('lastMonth');
  const [rangeA, setRangeA] = useState<Range>(() => rangeForPreset('thisMonth'));
  const [rangeB, setRangeB] = useState<Range>(() => rangeForPreset('lastMonth'));
  const [scope, setScope] = useState<EloScope>(eloSettings.scope || 'all');
  const [showDoubles, setShowDoubles] = useState(false);

  const applyPreset = (which: 'A' | 'B', key: PresetKey) => {
    if (which === 'A') {
      setPresetA(key);
      setRangeA(rangeForPreset(key));
    } else {
      setPresetB(key);
      setRangeB(rangeForPreset(key));
    }
  };

  const playedAll = useMemo(
    () => collectPlayedSingles(activities, matches, ignoredMerges),
    [activities, matches, ignoredMerges],
  );

  const scoped = useMemo(
    () => filterEloMatches(playedAll, { ...eloSettings, scope }),
    [playedAll, eloSettings, scope],
  );

  const sumA = useMemo(
    () => summarizePeriod(scoped, activities, rangeA.from, rangeA.to, today, doublesMatches),
    [scoped, activities, rangeA, today, doublesMatches],
  );
  const sumB = useMemo(
    () => summarizePeriod(scoped, activities, rangeB.from, rangeB.to, today, doublesMatches),
    [scoped, activities, rangeB, today, doublesMatches],
  );

  const scopedEloRes = useMemo(
    () => computeElo(playedAll, { ...eloSettings, scope }),
    [playedAll, scope, eloSettings],
  );

  const eloEndOf = (to: string) => {
    const cap = to > today ? today : to;
    let level = scopedEloRes.initial;
    for (const item of scopedEloRes.history) {
      if (item.date <= cap) level = item.after;
      else break;
    }
    return level;
  };

  const eloDeltaA = eloDeltaBetween(scopedEloRes.history, rangeA.from, rangeA.to, today);
  const eloDeltaB = eloDeltaBetween(scopedEloRes.history, rangeB.from, rangeB.to, today);
  const eloEndA = eloEndOf(rangeA.to);
  const eloEndB = eloEndOf(rangeB.to);

  const daysA = daysInclusive(rangeA.from, rangeA.to);
  const daysB = daysInclusive(rangeB.from, rangeB.to);

  const rows: {
    label: string;
    a: number | null;
    b: number | null;
    unit?: string;
    higherBetter?: boolean;
    format?: (v: number) => string;
  }[] = [
    { label: 'Dĺžka obdobia', a: daysA, b: daysB, unit: 'dní', higherBetter: undefined },
    { label: 'Odohrané dvojhry', a: sumA.played, b: sumB.played, higherBetter: true },
    { label: 'Výhry', a: sumA.wins, b: sumB.wins, higherBetter: true },
    { label: 'Prehry', a: sumA.losses, b: sumB.losses, higherBetter: false },
    { label: 'Úspešnosť zápasov', a: sumA.winRate, b: sumB.winRate, unit: '%', higherBetter: true },
    { label: 'Zápasy SSTZ (liga + turnaje)', a: sumA.sstzPlayed, b: sumB.sstzPlayed, higherBetter: true },
    { label: 'Výhry v zápasoch SSTZ', a: sumA.sstzWins, b: sumB.sstzWins, higherBetter: true },
    { label: 'Absolvované tréningy', a: sumA.trainings, b: sumB.trainings, higherBetter: true },
    { label: 'Objem tréningu', a: sumA.trainingHours, b: sumB.trainingHours, unit: 'hod', higherBetter: true, format: (v) => v.toFixed(1) },
    { label: 'Dni, kedy si hral / trénoval', a: sumA.activeDays, b: sumB.activeDays, unit: 'dní', higherBetter: true },
    { label: 'Najdlhšia šnúra výhier', a: sumA.bestWinStreak, b: sumB.bestWinStreak, higherBetter: true },
    { label: 'Získané / stratené sety', a: sumA.setsWon, b: sumB.setsWon, higherBetter: true, format: (v) => `${v}` },
    { label: 'Zmena orientačného ELO', a: eloDeltaA, b: eloDeltaB, unit: 'bodov', higherBetter: true },
    { label: 'Orientačné ELO na konci obdobia', a: eloEndA, b: eloEndB, higherBetter: true },
  ];

  const renderChange = (a: number | null, b: number | null, unit?: string, higherBetter?: boolean, format?: (v: number) => string) => {
    if (a == null || b == null) return <span className="hub-muted-text">–</span>;
    const diff = Math.round((a - b) * 10) / 10;
    const sign = diff > 0 ? '+' : '';
    const formatted = format ? `${diff > 0 ? '+' : ''}${format(diff)}` : `${sign}${diff}`;
    const cls =
      diff === 0 || higherBetter === undefined
        ? 'is-neutral'
        : (diff > 0) === higherBetter
          ? 'is-pos'
          : 'is-neg';
    const isPositive = diff > 0 && cls === 'is-pos';
    return (
      <span className={`hub-diff-badge ${cls}`}>
        {cls === 'is-pos' && isPositive ? <TrendingUp size={12} /> : cls === 'is-neg' && diff < 0 ? <TrendingDown size={12} /> : null}
        {formatted}
        {unit ? ` ${unit}` : ''}
      </span>
    );
  };

  const presetSelect = (which: 'A' | 'B', value: PresetKey) => (
    <select
      value={value}
      onChange={(e) => applyPreset(which, e.target.value as PresetKey)}
      aria-label={which === 'A' ? 'Predvolené obdobie A' : 'Predvolené obdobie B'}
    >
      <option value="thisMonth">Aktuálny mesiac</option>
      <option value="lastMonth">Minulý mesiac</option>
      <option value="last30">Posledných 30 dní</option>
      <option value="season">Táto sezóna SSTZ (júl–jún)</option>
      <option value="lastSeason">Minulá sezóna SSTZ</option>
      <option value="all">Celá história</option>
      <option value="custom">Vlastné dátumy</option>
    </select>
  );

  const barRows = [
    { label: 'Výhry', a: sumA.wins, b: sumB.wins },
    { label: 'Odohrané dvojhry', a: sumA.played, b: sumB.played },
    { label: 'Počet tréningov', a: sumA.trainings, b: sumB.trainings },
    { label: 'Hodiny tréningu', a: sumA.trainingHours, b: sumB.trainingHours },
  ];

  return (
    <div className="hub-stack">
      <section className="glass-panel hub-card">
        <div className="hub-section-head">
          <div>
            <span className="eyebrow">VÝKONNOSŤ V ČASE</span>
            <h2><BarChart3 size={22} /> Porovnanie dvoch období</h2>
          </div>
        </div>
        <p className="hub-muted-text">
          Zistíš napríklad, či ti stúpla úspešnosť po novom tréningovom bloku, alebo porovnáš aktuálny mesiac s minulým. Počítajú sa výlučne zápasy, ktoré skutočne prebehli (bez budúcnosti a bez duplicitných zápisov).
        </p>

        <div className="hub-compare-columns">
          <div className="hub-compare-box is-a">
            <strong>Obdobie A</strong>
            {presetSelect('A', presetA)}
            <label>
              Od dátumu
              <input type="date" value={rangeA.from} onChange={(e) => {
                const from = e.target.value;
                setPresetA('custom');
                setRangeA((r) => ({ ...r, from }));
              }} />
            </label>
            <label>
              Do dátumu
              <input type="date" value={rangeA.to} onChange={(e) => {
                const to = e.target.value;
                setPresetA('custom');
                setRangeA((r) => ({ ...r, to }));
              }} />
            </label>
            <small className="hub-muted-text">{fmtD(rangeA.from)} – {fmtD(rangeA.to)} ({daysA} dní)</small>
          </div>
          <div className="hub-compare-box is-b">
            <strong>Obdobie B</strong>
            {presetSelect('B', presetB)}
            <label>
              Od dátumu
              <input type="date" value={rangeB.from} onChange={(e) => {
                const from = e.target.value;
                setPresetB('custom');
                setRangeB((r) => ({ ...r, from }));
              }} />
            </label>
            <label>
              Do dátumu
              <input type="date" value={rangeB.to} onChange={(e) => {
                const to = e.target.value;
                setPresetB('custom');
                setRangeB((r) => ({ ...r, to }));
              }} />
            </label>
            <small className="hub-muted-text">{fmtD(rangeB.from)} – {fmtD(rangeB.to)} ({daysB} dní)</small>
          </div>
        </div>

        <div className="hub-form-grid hub-top-gap">
          <label>
            Typ zápasov v porovnaní
            <select value={scope} onChange={(e) => {
              const s = e.target.value as EloScope;
              setScope(s);
              updateEloSettings({ scope: s });
            }}>
              {(Object.keys(ELO_SCOPE_LABELS) as EloScope[]).map((k) => (
                <option key={k} value={k}>{ELO_SCOPE_LABELS[k]}</option>
              ))}
            </select>
          </label>
          <label className="hub-check-label">
            <input type="checkbox" checked={showDoubles} onChange={(e) => setShowDoubles(e.target.checked)} />
            Zobraziť štvorhry oddelene (nezapočítavajú sa do ELO)
          </label>
        </div>

        <div className="hub-chart-legend">
          <span><i className="hub-dot-a" /> Obdobie A ({rangeA.label})</span>
          <span><i className="hub-dot-b" /> Obdobie B ({rangeB.label})</span>
        </div>
        <div className="hub-bars-wrap">
          {barRows.map((r) => {
            const max = Math.max(r.a, r.b, 1);
            return (
              <div key={r.label} className="hub-bar-row">
                <div className="hub-bar-label">{r.label}</div>
                <div className="hub-bar-lines">
                  <div className="hub-bar-track">
                    <div className="hub-bar-fill hub-fill-a" style={{ width: `${(r.a / max) * 100}%` }} />
                  </div>
                  <div className="hub-bar-track">
                    <div className="hub-bar-fill hub-fill-b" style={{ width: `${(r.b / max) * 100}%` }} />
                  </div>
                </div>
                <div className="hub-bar-vals">{r.a} vs {r.b}</div>
              </div>
            );
          })}
        </div>

        <div className="hub-table-wrap hub-top-gap">
          <table className="hub-table hub-compare-table">
            <thead>
              <tr>
                <th>Štatistika</th>
                <th>Obdobie A</th>
                <th>Obdobie B</th>
                <th>Zmena (A − B)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const fmt = (v: number | null) =>
                  v == null
                    ? '–'
                    : r.label.includes('Úspešnosť')
                      ? `${v} %`
                      : r.label.includes('Objem')
                        ? `${Number(v).toFixed(1)} hod`
                        : r.format
                          ? r.format(v)
                          : String(v);
                return (
                  <tr key={r.label}>
                    <td>{r.label}</td>
                    <td><strong>{fmt(r.a)}</strong></td>
                    <td><strong>{fmt(r.b)}</strong></td>
                    <td>{renderChange(r.a, r.b, r.label.includes('Úspešnosť') ? 'p.b.' : r.label.includes('Objem') ? 'hod' : undefined, r.higherBetter)}</td>
                  </tr>
                );
              })}
              {showDoubles && (
                <>
                  <tr className="hub-subhead-row"><td colSpan={4}><strong>Štvorhry (samostatne — nezapočítavajú sa do orientačného ELO ani do dvojhier)</strong></td></tr>
                  <tr>
                    <td>Odohrané štvorhry</td>
                    <td><strong>{sumA.doublesPlayed}</strong></td>
                    <td><strong>{sumB.doublesPlayed}</strong></td>
                    <td>{renderChange(sumA.doublesPlayed, sumB.doublesPlayed)}</td>
                  </tr>
                  <tr>
                    <td>Víťazné štvorhry</td>
                    <td><strong>{sumA.doublesWins}</strong></td>
                    <td><strong>{sumB.doublesWins}</strong></td>
                    <td>{renderChange(sumA.doublesWins, sumB.doublesWins)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        <p className="hub-muted-text hub-small-note hub-top-gap">
          <Info size={13} style={{ verticalAlign: -2 }} /> Zmena úspešnosti je v percentuálnych bodoch (p.b.). Orientačné ELO SpinTrack — nie oficiálny rebríček SSTZ. ELO úroveň na konci obdobia berie posledné ELO dosiahnuté do koncového dátumu obdobia; zmenu zistí súčtom zmien v zápasoch daného obdobia.
        </p>
      </section>
    </div>
  );
};
