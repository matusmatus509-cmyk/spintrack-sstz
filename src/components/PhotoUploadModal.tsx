import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Lock, Upload, X, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useCommunity } from '../context/CommunityContext';
import { useDialog } from '../hooks/useDialog';
import type { PhotoItem } from '../types/hub';
import { compressImageToDataUrl, uploadPrivatePhoto, PHOTO_CATEGORY_LABELS } from '../utils/photoStorage';
import {
  describeEquipmentLabel,
  describeMatchLabel,
  describeActivityLabel,
} from '../utils/photoLinks';
import { localTodayIso } from '../utils/performance';

export interface PhotoTargetPreset {
  category?: PhotoItem['category'];
  equipmentType?: 'racket' | 'blade' | 'rubber';
  equipmentId?: string;
  matchId?: string;
  activityId?: string;
  label?: string;
  title?: string;
  date?: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  preset?: PhotoTargetPreset | null;
  onUploaded?: (ids: string[]) => void;
}

type TargetKind = 'none' | 'equipment' | 'match' | 'activity';

export const PhotoUploadModal: React.FC<Props> = ({ isOpen, onClose, preset, onUploaded }) => {
  const {
    addPhoto,
    updatePhoto,
    updateRacket,
    updateBlade,
    updateRubber,
    updateMatch,
    updateActivity,
    rackets,
    blades,
    rubbers,
    matches,
    activities,
  } = useApp();
  const { user } = useCommunity();

  const dialogRef = useDialog(isOpen, onClose);

  const [category, setCategory] = useState<PhotoItem['category']>('equipment');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [date, setDate] = useState(() => localTodayIso());
  const [sstzId, setSstzId] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  // Linking state (editable only when preset does not already lock one relation)
  const [targetKind, setTargetKind] = useState<TargetKind>('none');
  const [eqKind, setEqKind] = useState<'racket' | 'blade' | 'rubber'>('racket');
  const [eqId, setEqId] = useState('');
  const [matchId, setMatchId] = useState('');
  const [activityId, setActivityId] = useState('');

  const lockedByPreset = Boolean(
    preset && (preset.equipmentId || preset.matchId || preset.activityId),
  );

  useEffect(() => {
    if (!isOpen) return;
    setCategory(preset?.category || (preset?.equipmentId ? 'equipment' : preset?.matchId ? 'match' : 'training'));
    setTitle(preset?.title || '');
    setCaption('');
    setDate(preset?.date || localTodayIso());
    setSstzId('');
    setFiles([]);
    setPreviews([]);
    setError('');
    setDoneMsg('');
    setBusy(false);

    if (preset?.equipmentId && preset.equipmentType) {
      setTargetKind('equipment');
      setEqKind(preset.equipmentType);
      setEqId(preset.equipmentId);
      setMatchId('');
      setActivityId('');
    } else if (preset?.matchId) {
      setTargetKind('match');
      setMatchId(preset.matchId);
      setActivityId('');
      setEqId('');
    } else if (preset?.activityId) {
      setTargetKind('activity');
      setActivityId(preset.activityId);
      setMatchId('');
      setEqId('');
    } else {
      setTargetKind('none');
      setEqKind('racket');
      setEqId(rackets[0]?.id || '');
      setMatchId(matches[0]?.id || '');
      setActivityId(activities[0]?.id || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, preset]);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const onFilesPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    if (!picked.length) {
      setError('Vyber obrázkový súbor (JPG, PNG, WEBP…).');
      return;
    }
    setError('');
    setFiles(picked.slice(0, 12));
  };

  const effectiveEquipmentLabel = () => {
    if (targetKind !== 'equipment') return '';
    return describeEquipmentLabel(eqKind, eqId, { rackets, blades, rubbers });
  };

  const applyLinks = async (photoIds: string[], srcs: string[], createdFirstDate?: string) => {
    const primaryId = photoIds[0];
    if (targetKind === 'equipment' && eqId) {
      if (eqKind === 'racket') updateRacket(eqId, { photoId: primaryId });
      if (eqKind === 'blade') updateBlade(eqId, { photoId: primaryId });
      if (eqKind === 'rubber') updateRubber(eqId, { photoId: primaryId });
      void createdFirstDate;
    } else if (targetKind === 'match' && matchId) {
      updateMatch(matchId, { photoId: primaryId });
      const matchedActivity =
        activities.find((a) => a.linkedMatchId === matchId) ||
        activities.find((a) => matches.find((m) => m.id === matchId)?.sourceActivityId === a.id);
      if (matchedActivity) {
        const mergedPhotos = [...(matchedActivity.photos || []), ...srcs.filter((s) => !(matchedActivity.photos || []).includes(s))];
        updateActivity(matchedActivity.id, { photos: mergedPhotos });
      }
    } else if (targetKind === 'activity' && activityId) {
      const act = activities.find((a) => a.id === activityId);
      if (act) {
        updateActivity(act.id, { photos: [...(act.photos || []), ...srcs.filter((s) => !(act.photos || []).includes(s))] });
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!files.length) {
      setError('Vyber aspoň jednu fotku.');
      return;
    }
    if (targetKind === 'equipment' && !eqId) {
      setError('Vyber kus výbavy, ku ktorému fotka patrí.');
      return;
    }
    if (targetKind === 'match' && !matchId) {
      setError('Vyber zápas, ku ktorému fotku priradíš.');
      return;
    }
    if (targetKind === 'activity' && !activityId) {
      setError('Vyber aktivitu z denníka.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const photoIds: string[] = [];
      const srcs: string[] = [];
      const warnings: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const dataUrl = await compressImageToDataUrl(files[i], 1200, 0.76);
        const cleanTitle = (title.trim() || (files[i].name.replace(/\.[^.]+$/, '') || 'Fotografia')).slice(0, 90);
        const id = addPhoto({
          category,
          title: cleanTitle,
          caption: caption.trim() || undefined,
          date,
          src: dataUrl,
          sstzId: sstzId.trim() || undefined,
          equipmentType: targetKind === 'equipment' ? eqKind : undefined,
          equipmentId: targetKind === 'equipment' ? eqId : undefined,
          matchId: targetKind === 'match' ? matchId : undefined,
          activityId:
            targetKind === 'activity'
              ? activityId
              : targetKind === 'match'
                ? activities.find((a) => a.linkedMatchId === matchId)?.id || matches.find((m) => m.id === matchId)?.sourceActivityId
                : undefined,
        });
        photoIds.push(id);
        srcs.push(dataUrl);
        const uploadRes = await uploadPrivatePhoto(user?.id, id, dataUrl);
        if (uploadRes.path) {
          updatePhoto(id, { storagePath: uploadRes.path });
        } else if (uploadRes.warning && user) {
          warnings.push(uploadRes.warning);
        }
      }
      await applyLinks(photoIds, srcs);
      onUploaded?.(photoIds);
      if (warnings.length) {
        setDoneMsg('Fotky sú uložené v zariadení. ' + warnings[0]);
        setBusy(false);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Uloženie fotiek zlyhalo.');
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  const recentMatches = [...matches]
    .filter((m) => !m.isTeamResult)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 120);
  const recentActivities = [...activities]
    .sort((a, b) => `${b.date}${b.startTime || ''}`.localeCompare(`${a.date}${a.startTime || ''}`))
    .slice(0, 120);

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      style={{ zIndex: 1200 }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Pridať fotografie"
        className="glass-panel hub-modal"
        style={{
          width: 'min(620px, 100%)',
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: '22px',
          background: 'var(--bg-card)',
          color: 'var(--text-main)',
          borderRadius: 20,
        }}
      >
        <div className="hub-section-head">
          <h3><Camera size={20} /> Pridať fotografie</h3>
          <button type="button" className="hub-icon-btn" onClick={onClose} disabled={busy} aria-label="Zavrieť okno">
            <X size={20} />
          </button>
        </div>

        {preset?.label && (
          <div className="hub-info-banner">
            Prepojené s: <strong>{preset.label}</strong>
            {effectiveEquipmentLabel() ? '' : ''}
          </div>
        )}

        {doneMsg ? (
          <div className="hub-stack">
            <div className="hub-warning-box"><Upload size={18} /> <span>{doneMsg}</span></div>
            <button type="button" className="btn-primary" onClick={onClose}>Rozumiem, zavrieť</button>
          </div>
        ) : (
          <form className="hub-stack" onSubmit={handleSubmit}>
            <label className="hub-upload-drop">
              <Upload size={28} />
              <strong>{files.length ? `Vybraných fotiek: ${files.length}` : 'Vyber fotky zo zariadenia'}</strong>
              <small>Fotky sa automaticky skomprimujú, aby zbytočne nezaberali pamäť telefónu.</small>
              <input type="file" accept="image/*" multiple onChange={onFilesPicked} disabled={busy} />
            </label>

            {previews.length > 0 && (
              <div className="hub-photo-preview-strip">
                {previews.map((u, i) => (
                  <img key={i} src={u} alt={`Náhľad ${i + 1}`} />
                ))}
              </div>
            )}

            <div className="hub-form-grid">
              <label>
                Kategória fotky
                <select value={category} onChange={(e) => setCategory(e.target.value as PhotoItem['category'])}>
                  {(Object.keys(PHOTO_CATEGORY_LABELS) as PhotoItem['category'][]).map((key) => (
                    <option key={key} value={key}>{PHOTO_CATEGORY_LABELS[key]}</option>
                  ))}
                </select>
              </label>
              <label>
                Dátum fotky
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
              <label className="hub-span-2">
                Názov (voliteľné, zvýši sa automaticky názov súboru)
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Napr. Nová špongia na FH" maxLength={90} />
              </label>
              <label className="hub-span-2">
                Poznámka k fotke (len pre teba)
                <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={2} maxLength={300} placeholder="Napr. Stav poťahu po 30 hodinách hry" />
              </label>
            </div>

            {!lockedByPreset && (
              <div className="hub-settings-box hub-form-grid">
                <label className="hub-span-2">
                  Prepojiť fotku s položkou v aplikácii
                  <select
                    value={targetKind}
                    onChange={(e) => setTargetKind(e.target.value as TargetKind)}
                  >
                    <option value="none">Len do galérie (bez priradenia)</option>
                    <option value="equipment">Výbava (pálka, drevo alebo poťah)</option>
                    <option value="match">Konkrétny zápas</option>
                    <option value="activity">Záznam z denníka (tréning / zápas)</option>
                  </select>
                </label>

                {targetKind === 'equipment' && (
                  <>
                    <label>
                      Druh výbavy
                      <select
                        value={eqKind}
                        onChange={(e) => {
                          const k = e.target.value as 'racket' | 'blade' | 'rubber';
                          setEqKind(k);
                          setEqId(k === 'racket' ? rackets[0]?.id || '' : k === 'blade' ? blades[0]?.id || '' : rubbers[0]?.id || '');
                        }}
                      >
                        <option value="racket">Pálka (celý set)</option>
                        <option value="blade">Drevo</option>
                        <option value="rubber">Poťah</option>
                      </select>
                    </label>
                    <label>
                      Ktorá položka výbavy
                      <select value={eqId} onChange={(e) => setEqId(e.target.value)}>
                        <option value="">— Vyber —</option>
                        {eqKind === 'racket' && rackets.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        {eqKind === 'blade' && blades.map((b) => <option key={b.id} value={b.id}>{b.brand} {b.model}</option>)}
                        {eqKind === 'rubber' && rubbers.map((r) => <option key={r.id} value={r.id}>{r.brand} {r.model}</option>)}
                      </select>
                    </label>
                  </>
                )}

                {targetKind === 'match' && (
                  <label className="hub-span-2">
                    Zápas
                    <select value={matchId} onChange={(e) => {
                      setMatchId(e.target.value);
                      const m = matches.find((x) => x.id === e.target.value);
                      if (m) {
                        setDate(m.date.slice(0, 10));
                        if (!title) setTitle(`Zápas s ${m.opponentName}`);
                      }
                    }}>
                      <option value="">— Vyber zápas —</option>
                      {recentMatches.map((m) => (
                        <option key={m.id} value={m.id}>{describeMatchLabel(m)}</option>
                      ))}
                    </select>
                  </label>
                )}

                {targetKind === 'activity' && (
                  <label className="hub-span-2">
                    Záznam z denníka
                    <select value={activityId} onChange={(e) => {
                      setActivityId(e.target.value);
                      const a = activities.find((x) => x.id === e.target.value);
                      if (a) setDate(a.date.slice(0, 10));
                    }}>
                      <option value="">— Vyber aktivitu —</option>
                      {recentActivities.map((a) => (
                        <option key={a.id} value={a.id}>{describeActivityLabel(a)}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}

            <label>
              Odkaz alebo číslo z sstz.sk (voliteľné, iba poznámka pre teba)
              <input value={sstzId} onChange={(e) => setSstzId(e.target.value)} placeholder="https://www.sstz.sk/…" />
            </label>

            <div className="hub-privacy-note">
              <Lock size={16} />
              <span>
                Fotografie sú <strong>súkromné</strong>. Pri neprihlásení sú uložené iba v tomto prehliadači; pri prihlásení sa uložia do tvojej súkromnej zložky v cloude (prístup má len tvoje konto). Do verejných aktivít, feedu komunity ani rebríčka sa fotky nikdy neposielajú.
              </span>
            </div>

            {error && <div className="hub-warning-box">{error}</div>}

            <div className="hub-row-end">
              <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Zrušiť</button>
              <button type="submit" className="btn-primary" disabled={busy || !files.length}>
                <CheckCircle2 size={17} /> {busy ? 'Ukladám fotky…' : `Uložiť${files.length > 1 ? ` (${files.length})` : ''}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
};
