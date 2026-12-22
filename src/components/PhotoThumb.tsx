import React, { useEffect, useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import type { PhotoItem } from '../types/hub';
import { resolvePhotoDisplayUrl } from '../utils/photoStorage';

interface Props {
  photo: PhotoItem;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const PhotoThumb: React.FC<Props> = ({ photo, alt, className, style }) => {
  const [url, setUrl] = useState<string>(photo.src || '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    if (photo.src) {
      setUrl(photo.src);
      return;
    }
    if (!photo.storagePath) {
      setUrl('');
      return;
    }
    resolvePhotoDisplayUrl(photo)
      .then((u) => {
        if (alive) {
          setUrl(u);
          if (!u) setFailed(true);
        }
      })
      .catch(() => {
        if (alive) {
          setUrl('');
          setFailed(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [photo.src, photo.storagePath, photo.id]);

  if (failed || !url) {
    return (
      <div
        className={className}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          color: 'var(--text-muted)',
          background: 'var(--bg-secondary)',
          minHeight: 90,
          ...style,
        }}
      >
        {photo.storagePath && !failed ? <Loader2 size={20} className="spin" /> : <ImageOff size={20} />}
        <small style={{ fontSize: '0.7rem' }}>{photo.storagePath ? 'Načítavam…' : 'Fotka nedostupná'}</small>
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt ?? photo.title}
      className={className}
      style={{ objectFit: 'cover', display: 'block', width: '100%', height: '100%', ...style }}
      loading="lazy"
      onError={() => {
        if (url !== photo.src && photo.src) setUrl(photo.src);
        else setFailed(true);
      }}
    />
  );
};
