import React, { useMemo, useState } from 'react';
import {
  Camera,
  Plus,
  Lock,
  Download,
  ExternalLink,
  Edit3,
  Trash2,
  Link2,
  Unlink,
  Check,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useDialog } from '../../hooks/useDialog';
import type { PhotoItem } from '../../types/hub';
import { PHOTO_CATEGORY_LABELS } from '../../utils/photoStorage';
import { localTodayIso } from '../../utils/performance';
import {
  diaryPhotosNotInGallery,
  describeEquipmentLabel,
  describeMatchLabel,
  describeActivityLabel,
} from '../../utils/photoLinks';
import { PhotoThumb } from '../PhotoThumb';
import { PhotoUploadModal, type PhotoTargetPreset } from '../PhotoUploadModal';

type CategoryFilter = 'all' | PhotoItem['category'];

interface Props {
  onNavigate?: (tab: string) => void;
}

export const PhotosPanel: React.FC<Props> = ({ onNavigate }) => {
  const {
    photos,
    addPhoto,
    updatePhoto,
    deletePhoto,
    activities,
    matches,
    rackets,
    blades,
    rubbers,
    updateRacket,
    updateBlade,
    updateRubber,
    updateMatch,
    updateActivity,
  } = useApp();

  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadPreset, setUploadPreset] = useState<PhotoTargetPreset | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState('');

  const unimportedDiaryPhotos = useMemo(
    () => diaryPhotosNotInGallery(activities, photos),
    [activities, photos],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return photos
      .filter((p) => filter === 'all' || p.category === filter)
      .filter((p) => {
        if (!q) return true;
        const hay = `${p.title} ${p.caption || ''} ${p.date} ${p.sstzId || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [photos, filter, query]);

  const openUpload = (preset: PhotoTargetPreset | null) => {
    setUploadPreset(preset);
    setUploadOpen(true);
  };

  const handleImportDiaryPhotos = () => {
    let count = 0;
    for (const item of unimportedDiaryPhotos.slice(0, 200)) {
      const act = item.activity;
      const cat: PhotoItem['category'] =
        act.category === 'turnaj'
          ? 'tournament'
          : act.category === 'tréning'
            ? 'training'
            : 'match';
      addPhoto({
        category: cat,
        title: `Z denníka: ${act.opponentName || act.title || act.location || act.category}`,
        date: (act.date || localTodayIso()).slice(0, 10),
        src: item.src,
        activityId: act.id,
        matchId: act.linkedMatchId || undefined,
      });
      count++;
    }
    setImportMsg(
      count
        ? `Do galérie sa importovalo ${count} fotiek z denníka (v denníku ostali zachované).`
        : 'Žiadne nové fotky z denníka na import.',
    );
  };

  const activeIndex = filtered.findIndex((p) => p.id === activeId);
  const activePhoto = activeId ? photos.find((p) => p.id === activeId) || null : null;

  return (
    <div className="hub-stack">
      <section className="glass-panel hub-card">
        <div className="hub-section-head">
          <div>
            <span className="eyebrow">SÚKROMNÁ FOTOGALÉRIA</span>
            <h2><Camera size={22} /> Fotografie výbavy a zápasov</h2>
          </div>
          <button type="button" className="btn-primary hub-btn-small" onClick={() => openUpload(null)}>
            <Plus size={16} /> Pridať fotku
          </button>
        </div>

        <div className="hub-privacy-note">
          <Lock size={16} />
          <span>
            Fotky vidíš <strong>iba ty</strong> (u seba v zariadení a, ak si prihlásený, v tvojom súkromnom úložisku v cloude).
            Fotky sa <strong>nezverejňujú</strong> v komunite, rebríčku, priateľom ani na profile SSTZ.
          </span>
        </div>

        <div className="hub-filter-bar">
          <div className="hub-chip-row">
            <button type="button" className={`hub-chip${filter === 'all' ? ' is-active' : ''}`} onClick={() => setFilter('all')}>
              Všetky ({photos.length})
            </button>
            {(Object.keys(PHOTO_CATEGORY_LABELS) as PhotoItem['category'][]).map((key) => {
              const count = photos.filter((p) => p.category === key).length;
              return (
                <button
                  key={key}
                  type="button"
                  className={`hub-chip${filter === key ? ' is-active' : ''}`}
                  onClick={() => setFilter(key)}
                >
                  {PHOTO_CATEGORY_LABELS[key]} ({count})
                </button>
              );
            })}
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Hľadať podľa názvu alebo popisu…"
            className="hub-search-input"
            aria-label="Hľadať fotky"
          />
        </div>

        {unimportedDiaryPhotos.length > 0 && (
          <div className="hub-info-banner hub-between-wrap">
            <span>V denníku máš {unimportedDiaryPhotos.length} fotiek pri záznamoch aktivít, ktoré nie sú ešte aj v tejto galérii.</span>
            <button type="button" className="btn-secondary hub-btn-small" onClick={handleImportDiaryPhotos}>
              <Download size={14} /> Zobraziť ich aj v galérii
            </button>
          </div>
        )}
        {importMsg && <p className="hub-muted-text hub-small-note">{importMsg}</p>}

        {filtered.length === 0 ? (
          <div className="hub-empty">
            <Camera size={40} />
            <h3>{photos.length === 0 ? 'Tvoja galéria je zatiaľ prázdna' : 'Žiadne fotky nezodpovedajú filtru'}</h3>
            <p className="hub-muted-text">
              Pridaj fotku svojej rakety, novej špongie, pohľad z tréningu, kompletnú sadu alebo fotky z turnaja.
              Fotky vieš priradiť priamo ku kusom výbavy, konkrétnym zápasom aj záznamom z denníka.
            </p>
            <div className="hub-chip-row hub-center">
              <button
                type="button"
                className="btn-secondary hub-btn-small"
                onClick={() =>
                  openUpload({
                    category: 'equipment',
                    equipmentType: 'racket',
                    equipmentId: rackets[0]?.id || '',
                    label: rackets[0] ? `Pálka: ${rackets[0].name}` : 'Pálka',
                  })
                }
                disabled={!rackets.length}
              >
                <Camera size={14} /> Fotka pálky
              </button>
              <button
                type="button"
                className="btn-secondary hub-btn-small"
                onClick={() => {
                  const m = [...matches].filter((x) => !x.isTeamResult).sort((a, b) => b.date.localeCompare(a.date))[0];
                  openUpload({
                    category: 'match',
                    matchId: m?.id || '',
                    label: m ? describeMatchLabel(m) : 'Zápas',
                    title: m ? `Zápas s ${m.opponentName}` : '',
                    date: m?.date,
                  });
                }}
                disabled={!matches.length}
              >
                <Camera size={14} /> Fotka zo zápasu
              </button>
            </div>
          </div>
        ) : (
          <div className="hub-photo-grid">
            {filtered.map((photo) => (
              <button
                type="button"
                key={photo.id}
                className="hub-photo-card"
                onClick={() => setActiveId(photo.id)}
                aria-label={`Otvoriť fotku ${photo.title}`}
              >
                <div className="hub-photo-card-img">
                  <PhotoThumb photo={photo} style={{ width: '100%', height: '100%' }} />
                  <span className="hub-photo-chip">{PHOTO_CATEGORY_LABELS[photo.category] || 'Fotka'}</span>
                </div>
                <div className="hub-photo-card-body">
                  <strong>{photo.title}</strong>
                  <small>{photo.date.split('-').reverse().join('.')}</small>
                  {photo.equipmentId && photo.equipmentType && (
                    <small className="hub-photo-link-tag">
                      {describeEquipmentLabel(photo.equipmentType, photo.equipmentId, { rackets, blades, rubbers })}
                    </small>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <PhotoUploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        preset={uploadPreset}
      />

      {activePhoto && (
        <PhotoDetailDialog
          key={activePhoto.id}
          photo={activePhoto}
          hasPrev={filtered.length > 1}
          hasNext={filtered.length > 1}
          onPrev={() => {
            if (activeIndex >= 0) setActiveId(filtered[(activeIndex - 1 + filtered.length) % filtered.length].id);
          }}
          onNext={() => {
            if (activeIndex >= 0) setActiveId(filtered[(activeIndex + 1) % filtered.length].id);
          }}
          onClose={() => setActiveId(null)}
          onNavigate={onNavigate}
          onDelete={(id) => {
            deletePhoto(id);
            setActiveId(null);
          }}
          onSaveMeta={(id, patch) => updatePhoto(id, patch)}
          onLink={(id, link) => {
            // Linking to a new item also updates primary references on that item and mirrors to diary photos
            const target = photos.find((p) => p.id === id);
            updatePhoto(id, link);
            const srcs = target?.src ? [target.src] : [];
            if (link.equipmentId && link.equipmentType) {
              if (link.equipmentType === 'racket') updateRacket(link.equipmentId, { photoId: id });
              if (link.equipmentType === 'blade') updateBlade(link.equipmentId, { photoId: id });
              if (link.equipmentType === 'rubber') updateRubber(link.equipmentId, { photoId: id });
            }
            if (link.matchId) {
              updateMatch(link.matchId, { photoId: id });
              const linkedAct =
                activities.find((a) => a.linkedMatchId === link.matchId) ||
                activities.find((a) => matches.find((m) => m.id === link.matchId)?.sourceActivityId === a.id);
              if (linkedAct && srcs.length) {
                updateActivity(linkedAct.id, { photos: [...(linkedAct.photos || []), ...srcs.filter((s) => !(linkedAct.photos || []).includes(s))] });
              }
            }
            if (link.activityId) {
              const act = activities.find((a) => a.id === link.activityId);
              if (act && srcs.length) {
                updateActivity(act.id, { photos: [...(act.photos || []), ...srcs.filter((s) => !(act.photos || []).includes(s))] });
              }
            }
          }}
          equipmentItems={{ rackets, blades, rubbers }}
          matches={matches}
          activities={activities}
        />
      )}
    </div>
  );
};

const PhotoDetailDialog: React.FC<{
  photo: PhotoItem;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onDelete: (id: string) => void;
  onSaveMeta: (id: string, patch: Partial<PhotoItem>) => void;
  onLink: (
    id: string,
    link: Pick<PhotoItem, 'equipmentType' | 'equipmentId' | 'matchId' | 'activityId'>,
  ) => void;
  onNavigate?: (tab: string) => void;
  equipmentItems: {
    rackets: { id: string; name: string }[];
    blades: { id: string; brand: string; model: string }[];
    rubbers: { id: string; brand: string; model: string }[];
  };
  matches: { id: string; opponentName: string; date: string; score: string; result: string; competition: string; leagueName?: string; tournamentName?: string; isTeamResult?: boolean; source?: string; eventUrl?: string }[];
  activities: { id: string; opponentName?: string; title?: string; location?: string; date: string; category: string; matchScore?: string; matchResult?: string }[];
}> = ({
  photo,
  onPrev,
  onNext,
  onClose,
  onDelete,
  onSaveMeta,
  onLink,
  onNavigate,
  equipmentItems,
  matches,
  activities,
}) => {
  useDialog(true, onClose);
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [title, setTitle] = useState(photo.title);
  const [caption, setCaption] = useState(photo.caption || '');
  const [category, setCategory] = useState(photo.category);
  const [date, setDate] = useState(photo.date);

  const [linkKind, setLinkKind] = useState<'none' | 'equipment' | 'match' | 'activity'>(
    photo.equipmentId ? 'equipment' : photo.matchId ? 'match' : photo.activityId ? 'activity' : 'none',
  );
  const [eqKind, setEqKind] = useState<'racket' | 'blade' | 'rubber'>(photo.equipmentType || 'racket');
  const [eqId, setEqId] = useState(photo.equipmentId || '');
  const [matchId, setMatchId] = useState(photo.matchId || '');
  const [activityId, setActivityId] = useState(photo.activityId || '');

  const linkedMatch = photo.matchId ? matches.find((m) => m.id === photo.matchId) : undefined;
  const linkedActivity = photo.activityId ? activities.find((a) => a.id === photo.activityId) : undefined;

  const sstzLink =
    linkedMatch && (linkedMatch as { eventUrl?: string }).eventUrl
      ? (linkedMatch as { eventUrl?: string }).eventUrl!
      : photo.sstzId && /^https?:\/\//.test(photo.sstzId)
        ? photo.sstzId
        : null;

  return (
    <div className="modal-backdrop" style={{ zIndex: 1250 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="glass-panel hub-modal"
        role="dialog"
        aria-modal="true"
        aria-label={photo.title}
        style={{ background: 'var(--bg-card)', color: 'var(--text-main)', padding: 20, width: 'min(740px, 100%)', borderRadius: 20, maxHeight: '94vh', overflowY: 'auto' }}
      >
        <div className="hub-section-head">
          <span className="hub-badge">{PHOTO_CATEGORY_LABELS[photo.category]}</span>
          <div className="hub-inline-meta">
            {onPrev && onNext && (
              <>
                <button type="button" className="hub-icon-btn" onClick={onPrev} aria-label="Predchádzajúca fotka"><ChevronLeft size={20} /></button>
                <button type="button" className="hub-icon-btn" onClick={onNext} aria-label="Ďalšia fotka"><ChevronRight size={20} /></button>
              </>
            )}
            <button type="button" className="hub-icon-btn" onClick={onClose} aria-label="Zavrieť náhľad">✕</button>
          </div>
        </div>

        <div className="hub-lightbox-image">
          <PhotoThumb photo={photo} style={{ maxHeight: '58vh', width: '100%', borderRadius: 12 }} />
        </div>

        {editing ? (
          <form
            className="hub-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              onSaveMeta(photo.id, { title: title.trim() || photo.title, caption: caption.trim() || undefined, category, date });
              setEditing(false);
            }}
          >
            <label className="hub-span-2">
              Názov fotky
              <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={90} />
            </label>
            <label>
              Kategória
              <select value={category} onChange={(e) => setCategory(e.target.value as PhotoItem['category'])}>
                {(Object.keys(PHOTO_CATEGORY_LABELS) as PhotoItem['category'][]).map((k) => (
                  <option key={k} value={k}>{PHOTO_CATEGORY_LABELS[k]}</option>
                ))}
              </select>
            </label>
            <label>
              Dátum
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </label>
            <label className="hub-span-2">
              Popis
              <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={2} />
            </label>
            <div className="hub-span-2 hub-actions-row">
              <button type="submit" className="btn-primary hub-btn-small"><Check size={15} /> Uložiť popis</button>
              <button type="button" className="btn-secondary hub-btn-small" onClick={() => setEditing(false)}>Zrušiť</button>
            </div>
          </form>
        ) : (
          <>
            <h3 style={{ margin: '10px 0 4px' }}>{photo.title}</h3>
            <p className="hub-muted-text hub-small-note" style={{ margin: '0 0 8px' }}>
              {photo.date.split('-').reverse().join('.')} · <Lock size={12} style={{ verticalAlign: -2 }} /> Súkromná fotka (iba pre teba)
            </p>
            {photo.caption && <p style={{ margin: '6px 0' }}>{photo.caption}</p>}
            <div className="hub-actions-row">
              <button type="button" className="btn-secondary hub-btn-small" onClick={() => setEditing(true)}>
                <Edit3 size={14} /> Upraviť popis
              </button>
              <button type="button" className="btn-secondary hub-btn-small" onClick={() => setLinking((v) => !v)}>
                <Link2 size={14} /> {linking ? 'Zavrieť priraďovanie' : 'Prepojiť / zmeniť priradenie'}
              </button>
              {sstzLink && (
                <a className="btn-secondary hub-btn-small" href={sstzLink} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={14} /> Odkaz na SSTZ
                </a>
              )}
            </div>
          </>
        )}

        {/* Linked objects */}
        <div className="hub-linked-box">
          {photo.equipmentId && photo.equipmentType && (
            <div className="hub-linked-row">
              <span>Pripojené k výbave: <strong>{describeEquipmentLabel(photo.equipmentType, photo.equipmentId, equipmentItems)}</strong></span>
              {onNavigate && (
                <button type="button" className="btn-secondary hub-btn-xs" onClick={() => { onClose(); onNavigate('equipment'); }}>
                  Otvoriť výbavu
                </button>
              )}
            </div>
          )}
          {linkedMatch && (
            <div className="hub-linked-row">
              <span>
                Zápas: <strong>{describeMatchLabel(linkedMatch as never)}</strong>
                {(linkedMatch.source === 'SSTZ' || linkedMatch.source === 'SSTZ_TOURNAMENT') && (
                  <small style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 3 }}>
                    <ShieldCheck size={12} /> Oficiálny záznam zo SSTZ
                  </small>
                )}
              </span>
              {onNavigate && (
                <button type="button" className="btn-secondary hub-btn-xs" onClick={() => { onClose(); onNavigate('matches'); }}>
                  Otvoriť zápasy
                </button>
              )}
            </div>
          )}
          {linkedActivity && (
            <div className="hub-linked-row">
              <span>Z denníka: <strong>{describeActivityLabel(linkedActivity as never)}</strong></span>
              {onNavigate && (
                <button type="button" className="btn-secondary hub-btn-xs" onClick={() => { onClose(); onNavigate('diary'); }}>
                  Otvoriť denník
                </button>
              )}
            </div>
          )}
          {!photo.equipmentId && !linkedMatch && !linkedActivity && (
            <span className="hub-muted-text hub-small-note">Táto fotka zatiaľ nie je priradená ku konkrétnej položke.</span>
          )}
        </div>

        {linking && (
          <div className="hub-settings-box hub-stack">
            <strong><Link2 size={15} /> K čomu patrí táto fotka?</strong>
            <select value={linkKind} onChange={(e) => setLinkKind(e.target.value as typeof linkKind)} aria-label="Druh prepojenia fotky">
              <option value="none">Bez priradenia (len galéria)</option>
              <option value="equipment">Kus výbavy</option>
              <option value="match">Zápas</option>
              <option value="activity">Aktivita z denníka</option>
            </select>
            {linkKind === 'equipment' && (
              <div className="hub-form-grid">
                <select value={eqKind} onChange={(e) => {
                  const k = e.target.value as 'racket' | 'blade' | 'rubber';
                  setEqKind(k);
                  setEqId(k === 'racket' ? equipmentItems.rackets[0]?.id || '' : k === 'blade' ? equipmentItems.blades[0]?.id || '' : equipmentItems.rubbers[0]?.id || '');
                }}>
                  <option value="racket">Pálka</option>
                  <option value="blade">Drevo</option>
                  <option value="rubber">Poťah</option>
                </select>
                <select value={eqId} onChange={(e) => setEqId(e.target.value)}>
                  <option value="">— Vyber položku —</option>
                  {eqKind === 'racket' && equipmentItems.rackets.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  {eqKind === 'blade' && equipmentItems.blades.map((b) => <option key={b.id} value={b.id}>{b.brand} {b.model}</option>)}
                  {eqKind === 'rubber' && equipmentItems.rubbers.map((r) => <option key={r.id} value={r.id}>{r.brand} {r.model}</option>)}
                </select>
              </div>
            )}
            {linkKind === 'match' && (
              <select value={matchId} onChange={(e) => setMatchId(e.target.value)}>
                <option value="">— Vyber zápas —</option>
                {[...matches].filter((m) => !m.isTeamResult).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 120).map((m) => (
                  <option key={m.id} value={m.id}>{describeMatchLabel(m as never)}</option>
                ))}
              </select>
            )}
            {linkKind === 'activity' && (
              <select value={activityId} onChange={(e) => setActivityId(e.target.value)}>
                <option value="">— Vyber aktivitu —</option>
                {[...activities].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 120).map((a) => (
                  <option key={a.id} value={a.id}>{describeActivityLabel(a as never)}</option>
                ))}
              </select>
            )}
            <div className="hub-actions-row">
              <button
                type="button"
                className="btn-primary hub-btn-small"
                onClick={() => {
                  onLink(photo.id, {
                    equipmentType: linkKind === 'equipment' && eqId ? eqKind : undefined,
                    equipmentId: linkKind === 'equipment' && eqId ? eqId : undefined,
                    matchId: linkKind === 'match' && matchId ? matchId : undefined,
                    activityId: linkKind === 'activity' && activityId ? activityId : undefined,
                  });
                  setLinking(false);
                }}
              >
                <Check size={14} /> Uložiť prepojenie
              </button>
              {(photo.equipmentId || photo.matchId || photo.activityId) && (
                <button
                  type="button"
                  className="btn-secondary hub-btn-small"
                  onClick={() => {
                    onLink(photo.id, {});
                    setLinking(false);
                  }}
                >
                  <Unlink size={14} /> Zrušiť priradenie
                </button>
              )}
            </div>
          </div>
        )}

        <div className="hub-delete-zone">
          {confirmDel ? (
            <div className="hub-warning-box">
              <span>Naozaj natrvalo zmazať túto fotku? Zmizne aj z pripojenej výbavy, zápasu alebo denníka.</span>
              <div className="hub-actions-row">
                <button type="button" className="btn-primary" onClick={() => onDelete(photo.id)}>Áno, zmazať fotku</button>
                <button type="button" className="btn-secondary" onClick={() => setConfirmDel(false)}>Ponechať</button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn-secondary hub-btn-small" onClick={() => setConfirmDel(true)}>
              <Trash2 size={14} /> Zmazať fotku
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
