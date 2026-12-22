import React, { useMemo, useState } from 'react';
import { Camera, ExternalLink, TrendingUp, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { PhotoItem } from '../types/hub';
import type { NavTab } from './Navigation';
import { photosForMatch } from '../utils/photoLinks';
import { PhotoThumb } from './PhotoThumb';
import { PhotoUploadModal } from './PhotoUploadModal';

interface Props {
  match: {
    id: string;
    date?: string;
    source?: string;
    eventUrl?: string;
    opponentLabel: string;
  };
  onNavigate?: (tab: NavTab) => void;
}

export const MatchPhotosInline: React.FC<Props> = ({ match, onNavigate }) => {
  const { photos, activities } = useApp();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewing, setViewing] = useState<PhotoItem | null>(null);

  const linked = useMemo(
    () => photosForMatch(photos, { id: match.id }, activities),
    [photos, match.id, activities],
  );

  const isSstz = match.source === 'SSTZ' || match.source === 'SSTZ_TOURNAMENT';

  return (
    <div className="match-photos-inline" style={{ marginTop: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <strong style={{ fontSize: '0.82rem' }}>
          <Camera size={14} style={{ verticalAlign: -3, marginRight: 5 }} />
          Fotky z tohto zápasu {linked.length ? `(${linked.length})` : ''}
        </strong>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: '0.75rem', padding: '5px 9px' }}
            onClick={() => setUploadOpen(true)}
          >
            <Camera size={13} /> Pridať fotku
          </button>
          {onNavigate && (
            <>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: '0.75rem', padding: '5px 9px' }}
                onClick={() => onNavigate('opponents')}
                title="Bilancia, štatistiky a postrehy k súperovi"
              >
                <Users size={13} /> Súper
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: '0.75rem', padding: '5px 9px' }}
                onClick={() => onNavigate('elo')}
                title="Orientačné ELO SpinTrack (nie oficiálny rebríček SSTZ)"
              >
                <TrendingUp size={13} /> ELO
              </button>
            </>
          )}
          {isSstz && match.eventUrl && (
            <a
              href={match.eventUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
              style={{ fontSize: '0.75rem', padding: '5px 9px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              sstz.sk <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>

      {linked.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))', gap: 8 }}>
          {linked.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setViewing(p)}
              title={p.title}
              style={{ padding: 0, border: '1px solid var(--border-subtle)', borderRadius: 10, overflow: 'hidden', cursor: 'pointer', background: 'var(--bg-secondary)', height: 74 }}
            >
              <PhotoThumb photo={p} style={{ height: '100%', width: '100%' }} />
            </button>
          ))}
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          Pri tomto zápase zatiaľ nie sú priradené súkromné fotky.
        </p>
      )}

      <PhotoUploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        preset={{
          category: isSstz ? (match.source === 'SSTZ' ? 'match' : 'tournament') : 'match',
          matchId: match.id,
          title: `Zápas s ${match.opponentLabel || 'súperom'}`,
          date: (match.date || '').slice(0, 10),
          label: `${match.date || ''} · proti ${match.opponentLabel || 'súperom'}${isSstz ? ' · SSTZ' : ''}`,
        }}
      />

      {viewing && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1300 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setViewing(null);
          }}
        >
          <div
            className="glass-panel"
            role="dialog"
            aria-modal="true"
            aria-label={viewing.title}
            style={{ background: 'var(--bg-card)', color: 'var(--text-main)', padding: 16, borderRadius: 16, width: 'min(640px, 94vw)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong>{viewing.title}</strong>
              <button type="button" className="btn-secondary" onClick={() => setViewing(null)}>Zavrieť</button>
            </div>
            <PhotoThumb photo={viewing} style={{ maxHeight: '70vh', width: '100%', borderRadius: 10 }} />
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 8 }}>
              {viewing.date.split('-').reverse().join('.')} · {viewing.caption || 'Súkromná fotka'} {onNavigate ? '' : ''}
            </p>
            {onNavigate && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setViewing(null);
                  onNavigate('photos');
                }}
              >
                Otvoriť v galérii fotiek
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
