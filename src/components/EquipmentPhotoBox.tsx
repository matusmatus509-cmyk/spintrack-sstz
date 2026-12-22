import React, { useState } from 'react';
import { Camera, Trash2, Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PhotoThumb } from './PhotoThumb';
import { PhotoUploadModal } from './PhotoUploadModal';
import { photosForEquipment, describeEquipmentLabel } from '../utils/photoLinks';

interface Props {
  kind: 'racket' | 'blade' | 'rubber';
  itemId: string;
  primaryPhotoId?: string;
}

export const EquipmentPhotoBox: React.FC<Props> = ({ kind, itemId, primaryPhotoId }) => {
  const {
    photos,
    rackets,
    blades,
    rubbers,
    updatePhoto,
    updateRacket,
    updateBlade,
    updateRubber,
  } = useApp();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewerIdx, setViewerIdx] = useState<number | null>(null);

  const linked = photosForEquipment(photos, kind, itemId, primaryPhotoId);
  const label = describeEquipmentLabel(kind, itemId, { rackets, blades, rubbers });

  const primaryPhoto =
    linked.find((p) => p.id === primaryPhotoId) || linked[0] || null;

  const setAsMain = (photoId: string) => {
    if (kind === 'racket') updateRacket(itemId, { photoId });
    if (kind === 'blade') updateBlade(itemId, { photoId });
    if (kind === 'rubber') updateRubber(itemId, { photoId });
  };

  const unlinkPhoto = (photoId: string) => {
    const p = photos.find((x) => x.id === photoId);
    if (p && p.equipmentId === itemId && p.equipmentType === kind) {
      updatePhoto(photoId, { equipmentId: undefined, equipmentType: undefined });
    }
    if (primaryPhotoId === photoId) {
      if (kind === 'racket') updateRacket(itemId, { photoId: undefined });
      if (kind === 'blade') updateBlade(itemId, { photoId: undefined });
      if (kind === 'rubber') updateRubber(itemId, { photoId: undefined });
    }
    setViewerIdx(null);
  };

  return (
    <div className="eq-photo-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {primaryPhoto ? (
        <div className="eq-photo-preview">
          <button
            type="button"
            onClick={() => setViewerIdx(0)}
            className="eq-photo-img-btn"
            aria-label={`Zobraziť fotku: ${primaryPhoto.title}`}
            style={{ padding: 0, border: 0, background: 'transparent', cursor: 'pointer', width: '100%', textAlign: 'left' }}
          >
            <PhotoThumb
              photo={primaryPhoto}
              style={{ height: 140, width: '100%', borderRadius: 12, border: '1px solid var(--border-subtle)' }}
            />
          </button>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {linked.length > 1 ? `${linked.length} fotiek tejto výbavy` : 'Fotka výbavy'} · súkromné
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn-secondary hub-btn-xs" onClick={() => setUploadOpen(true)}>
                <Plus size={13} /> Ďalšia
              </button>
              <button type="button" className="btn-secondary hub-btn-xs" onClick={() => setViewerIdx(0)}>
                Spravovať
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="btn-secondary"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            width: '100%',
            padding: '10px 12px',
            fontSize: '0.82rem',
          }}
        >
          <Camera size={16} /> Pridať fotku výbavy
        </button>
      )}

      <PhotoUploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        preset={{
          category: 'equipment',
          equipmentType: kind,
          equipmentId: itemId,
          label,
          title: label.split(': ')[1] || label,
        }}
      />

      {viewerIdx !== null && linked[viewerIdx] && (
        <EquipmentPhotoOverlay
          photos={linked}
          index={viewerIdx}
          onChangeIndex={setViewerIdx}
          onClose={() => setViewerIdx(null)}
          onSetMain={(id) => {
            setAsMain(id);
            setViewerIdx(null);
          }}
          onUnlink={unlinkPhoto}
        />
      )}
    </div>
  );
};

const EquipmentPhotoOverlay: React.FC<{
  photos: ReturnType<typeof photosForEquipment>;
  index: number;
  onChangeIndex: (i: number) => void;
  onClose: () => void;
  onSetMain: (id: string) => void;
  onUnlink: (id: string) => void;
}> = ({ photos, index, onChangeIndex, onClose, onSetMain, onUnlink }) => {
  const photo = photos[index];
  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 1250 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel hub-modal" style={{ background: 'var(--bg-card)', color: 'var(--text-main)', padding: 20, width: 'min(680px, 100%)', borderRadius: 18 }}>
        <div className="hub-section-head">
          <h3 style={{ margin: 0 }}>{photo.title}</h3>
          <button type="button" className="hub-icon-btn" onClick={onClose} aria-label="Zavrieť">✕</button>
        </div>
        <div style={{ position: 'relative' }}>
          <PhotoThumb photo={photo} style={{ maxHeight: '62vh', width: '100%', borderRadius: 12, background: 'var(--bg-secondary)' }} />
          {photos.length > 1 && (
            <>
              <button
                type="button"
                className="btn-secondary"
                aria-label="Predchádzajúca fotka"
                style={{ position: 'absolute', left: 8, top: '45%' }}
                onClick={() => onChangeIndex((index - 1 + photos.length) % photos.length)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                className="btn-secondary"
                aria-label="Ďalšia fotka"
                style={{ position: 'absolute', right: 8, top: '45%' }}
                onClick={() => onChangeIndex((index + 1) % photos.length)}
              >
                <ChevronRight size={18} />
              </button>
            </>
          )}
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          {photo.caption ? `${photo.caption} · ` : ''}{photo.date.split('-').reverse().join('.')} · {index + 1} / {photos.length} · Fotka je súkromná.
        </p>
        <div className="hub-actions-row">
          <button type="button" className="btn-primary hub-btn-small" onClick={() => onSetMain(photo.id)}>
            Nastaviť ako hlavnú fotku
          </button>
          <button type="button" className="btn-secondary hub-btn-small" onClick={() => onUnlink(photo.id)}>
            <Trash2 size={14} /> Odpojiť od tejto výbavy
          </button>
        </div>
      </div>
    </div>
  );
};
