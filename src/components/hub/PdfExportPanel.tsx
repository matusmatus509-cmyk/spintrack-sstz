import React, { useMemo, useState } from 'react';
import { FileDown, Eye, Lock, Loader2, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useCommunity } from '../../context/CommunityContext';
import type { StatCardPreferences, PlayerSstzRankingsData } from '../../types/hub';
import { collectPlayedSingles, localTodayIso, monthBounds, currentSeasonLabel } from '../../utils/performance';
import { buildPlayerCardData, type PlayerCardData } from '../../utils/playerCard';
import { loadPhotoAsJpegDataUrl } from '../../utils/photoStorage';
import { currentMonth } from '../../utils/recaps';
import { OfficialSstzRankingCard } from './OfficialSstzRankingCard';
import { PhotoThumb } from '../PhotoThumb';

export const PdfExportPanel: React.FC<{
  initialPrefs?: Partial<StatCardPreferences>;
  officialRankings?: PlayerSstzRankingsData | null;
  onOfficialLoaded?: (d: PlayerSstzRankingsData) => void;
}> = ({ initialPrefs, officialRankings: externalOfficial, onOfficialLoaded }) => {
  const {
    cardPreferences,
    updateCardPreferences,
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

  const prefs = useMemo<StatCardPreferences>(
    () => ({ ...cardPreferences, ...(initialPrefs || {}) }),
    [cardPreferences, initialPrefs],
  );

  // Official rankings ONLY from live data fetched in this session via official card (never persisted guesses).
  const [liveOfficial, setLiveOfficial] = useState<PlayerSstzRankingsData | null>(null);
  const liveOfficials = liveOfficial || externalOfficial || null;

  const [busy, setBusy] = useState<'preview' | 'download' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewCard, setPreviewCard] = useState<PlayerCardData | null>(null);

  const played = useMemo(
    () => collectPlayedSingles(activities, matches, ignoredMerges),
    [activities, matches, ignoredMerges],
  );

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === prefs.photoId) || null,
    [photos, prefs.photoId],
  );

  const buildData = async (): Promise<PlayerCardData> => {
    let photoDataUrl: string | undefined;
    if (selectedPhoto) {
      try {
        const resolved = await loadPhotoAsJpegDataUrl(selectedPhoto);
        photoDataUrl = resolved || undefined;
      } catch {
        photoDataUrl = undefined;
      }
    }

    // For preview, filter only official data whose period matches? Keep current live rankings only when showSstz.
    const card = buildPlayerCardData({
      preferences: prefs,
      activities,
      matches,
      doublesMatches,
      playedSingles: played,
      goals,
      eloSettings,
      sstzProfile,
      tournamentProfile,
      accountDisplayName: profile?.display_name || undefined,
      accountClub: profile?.club || undefined,
      officialRankings: prefs.showSstz ? (liveOfficials || undefined) : undefined,
      photoDataUrl,
    });
    return card;
  };

  const handlePreview = async () => {
    setBusy('preview');
    setError('');
    try {
      const data = await buildData();
      const { loadPdfFontsInBrowser, generateStatCardPdf } = await import('../../utils/pdfExport');
      const fonts = await loadPdfFontsInBrowser();
      const bytes = generateStatCardPdf(data, fonts);
      const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
      setPreviewCard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Náhľad PDF sa nepodarilo vytvoriť.');
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async () => {
    setBusy('download');
    setError('');
    setNotice('');
    try {
      const data = await buildData();
      const { downloadStatCardPdf } = await import('../../utils/pdfExport');
      await downloadStatCardPdf(data);
      setNotice('PDF štatistická karta bola stiahnutá do tvojho zariadenia.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF sa nepodarilo stiahnuť.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="hub-stack">
      <section className="glass-panel hub-card">
        <div className="hub-section-head">
          <div>
            <span className="eyebrow">TVÁRENIE A EXPORT</span>
            <h2><FileDown size={22} /> Vlastná štatistická karta (PDF)</h2>
          </div>
        </div>
        <p className="hub-muted-text">
          Vytvor prehľadnú stranu PDF so svojou fotkou, výsledkami za zvolené obdobie, objemom tréningov, vývojom orientačného ELO, splnenými cieľmi a štatistikou zo SSTZ. Súkromné poznámky sa do PDF <strong>neuvádzajú</strong>, ak ich nevložíš sám do poľa poznámky nižšie.
        </p>

        <div className="hub-form-grid">
          <label>
            Zobrazované meno na karte
            <input
              value={prefs.playerName}
              onChange={(e) => updateCardPreferences({ playerName: e.target.value })}
              placeholder={sstzProfile?.name || profile?.display_name || 'Meno hráča'}
              maxLength={70}
            />
          </label>
          <label>
            Klub / popis pod menom
            <input
              value={prefs.clubText}
              onChange={(e) => updateCardPreferences({ clubText: e.target.value })}
              placeholder={sstzProfile?.clubName || profile?.club || 'Klub, pôsobisko'}
              maxLength={70}
            />
          </label>
          <label>
            Obdobie štatistiky
            <select value={prefs.periodMode} onChange={(e) => updateCardPreferences({ periodMode: e.target.value as StatCardPreferences['periodMode'] })}>
              <option value="month">Konkrétny mesiac</option>
              <option value="30days">Posledných 30 dní</option>
              <option value="season">Aktuálna sezóna SSTZ (júl–jún)</option>
              <option value="all">Všetky odohrané zápasy</option>
              <option value="custom">Vlastné obdobie od – do</option>
            </select>
          </label>
          {prefs.periodMode === 'month' && (
            <label>
              Mesiac
              <input type="month" value={prefs.month || currentMonth()} onChange={(e) => updateCardPreferences({ month: e.target.value })} />
            </label>
          )}
          {prefs.periodMode === 'custom' && (
            <>
              <label>
                Od dátumu
                <input type="date" value={prefs.customFrom || monthBounds(currentMonth()).from} onChange={(e) => updateCardPreferences({ customFrom: e.target.value })} />
              </label>
              <label>
                Do dátumu
                <input type="date" value={prefs.customTo || localTodayIso()} onChange={(e) => updateCardPreferences({ customTo: e.target.value })} />
              </label>
            </>
          )}
          <label>
            Farebný štýl karty
            <select value={prefs.theme} onChange={(e) => updateCardPreferences({ theme: e.target.value as StatCardPreferences['theme'] })}>
              <option value="green">Stolnotenisová zelená</option>
              <option value="blue">Súťažná modrá</option>
              <option value="graphite">Grafitová elegantná</option>
            </select>
          </label>

          <label className="hub-span-2">
            Fotka na štatistickú kartu (voliteľná)
            <div className="hub-inline-meta" style={{ alignItems: 'center', marginTop: 6 }}>
              <select
                value={prefs.photoId}
                onChange={(e) => updateCardPreferences({ photoId: e.target.value })}
                style={{ flex: 1 }}
              >
                <option value="">Bez fotky (čistá karta)</option>
                {photos.map((p) => (
                  <option key={p.id} value={p.id}>{p.title} ({p.date})</option>
                ))}
              </select>
              {selectedPhoto && (
                <div style={{ width: 64, height: 64, flexShrink: 0 }}>
                  <PhotoThumb photo={selectedPhoto} style={{ borderRadius: 10, width: 64, height: 64 }} />
                </div>
              )}
            </div>
            {!photos.length && (
              <small className="hub-muted-text">Tip: najprv si pridaj svoju fotku v sekcii Fotografie, potom ju tu vyberieš.</small>
            )}
          </label>

          <label className="hub-span-2">
            Vlastný text na spodok karty (voliteľné — zobrazí sa iba to, čo sem napíšeš)
            <textarea
              value={prefs.note}
              onChange={(e) => updateCardPreferences({ note: e.target.value })}
              rows={2}
              maxLength={200}
              placeholder="Napr. Cieľ na rok 2027: postúpiť do druhej ligy!"
            />
          </label>
        </div>

        <h4 className="hub-subsection-title">Čo má karta obsahovať</h4>
        <div className="hub-check-grid">
          {[
            ['showResults', 'Výsledky zápasov (výhry, prehry, úspešnosť)'],
            ['showTrainings', 'Objem tréningov (počet a hodiny)'],
            ['showElo', 'Orientačné ELO SpinTrack'],
            ['showSstz', 'Štatistika a kariéra SSTZ'],
            ['showDoubles', 'Štvorhry (samostatný prehľad)'],
            ['showGoals', 'Prehľad mojich cieľov a postup'],
            ['showOpponents', 'Najčastejší súperi v období'],
          ].map(([key, label]) => (
            <label key={key} className="hub-check-label">
              <input
                type="checkbox"
                checked={Boolean(prefs[key as keyof StatCardPreferences])}
                onChange={(e) => updateCardPreferences({ [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </div>

        {error && <div className="hub-warning-box" role="alert">{error}</div>}
        {notice && (
          <div className="hub-success-box" role="status">
            <Sparkles size={18} /> <span>{notice}</span>
          </div>
        )}

        <div className="hub-actions-row hub-top-gap">
          <button type="button" className="btn-primary" onClick={handleDownload} disabled={busy !== null}>
            {busy === 'download' ? <Loader2 size={17} className="spin" /> : <FileDown size={17} />}
            {busy === 'download' ? 'Generujem PDF…' : 'Stiahnuť PDF štatistickú kartu'}
          </button>
          <button type="button" className="btn-secondary" onClick={handlePreview} disabled={busy !== null}>
            {busy === 'preview' ? <Loader2 size={17} className="spin" /> : <Eye size={17} />}
            {busy === 'preview' ? 'Vytváram náhľad…' : 'Ukázať náhľad PDF'}
          </button>
        </div>

        <div className="hub-privacy-note hub-top-gap">
          <Lock size={16} />
          <span>
            Generovanie PDF prebieha <strong>priamo v tvojom prehliadači</strong> — súbor sa nikam neposiela na server.
            {seasonPreviewLabel(prefs.periodMode, prefs.month, prefs.customFrom, prefs.customTo)}
          </span>
        </div>

        {previewUrl && (
          <div className="hub-pdf-preview-box">
            <div className="hub-section-head">
              <strong>Vygenerovaný náhľad</strong>
              {previewCard && <small className="hub-muted-text">{previewCard.periodLabel}</small>}
            </div>
            <iframe
              title="Náhľad štatistickej karty PDF"
              src={previewUrl}
              style={{ width: '100%', height: 540, border: '1px solid var(--border-subtle)', borderRadius: 12, background: '#fff' }}
            />
          </div>
        )}
      </section>

      <div className="hub-muted-text hub-small-note">
        Chceš mať na PDF aj oficiálne body z rebríčka SSTZ? Načítaj ich v karte nižšie (alebo v sekcii ELO) a zaškrtni „Štatistika a kariéra SSTZ“. Do karty vložíme oficiálne body výhradne poživo načítané z oficiálneho webu sstz.sk.
      </div>

      <OfficialSstzRankingCard
        compact
        onLoaded={(data) => {
          setLiveOfficial(data);
          onOfficialLoaded?.(data);
        }}
      />
      {liveOfficials && (
        <p className="hub-muted-text hub-small-note">
          Načítané oficiálne body zo sstz.sk (kontrola: {new Date(liveOfficials.checkedAt).toLocaleString('sk-SK')}) budú pripravené na tvojej PDF karte.
        </p>
      )}
    </div>
  );
};

function seasonPreviewLabel(mode: string, month: string, from: string, to: string): string {
  if (mode === 'month') return ` Obdobie: ${month || currentMonth()}.`;
  if (mode === 'season') return ` Obdobie: sezóna ${currentSeasonLabel()} (júl – jún).`;
  if (mode === '30days') return ' Obdobie: posledných 30 dní.';
  if (mode === 'custom') return from || to ? ` Obdobie: ${from || '?'} – ${to || '?'}.` : '';
  return ' Obdobie: celá dostupná história.';
}
