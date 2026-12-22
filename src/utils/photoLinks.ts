import type { PhotoItem } from '../types/hub';
import type { ActivityRecord, MatchRecord } from '../types';

/** Finds all gallery photos linked to a specific equipment item (or its primary photoId). */
export function photosForEquipment(
  photos: PhotoItem[],
  kind: 'racket' | 'blade' | 'rubber',
  equipmentId: string,
  primaryPhotoId?: string,
): PhotoItem[] {
  return (photos || [])
    .filter(
      (p) =>
        (p.equipmentType === kind && p.equipmentId === equipmentId) ||
        (Boolean(primaryPhotoId) && p.id === primaryPhotoId),
    )
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/** Returns activity IDs linked to a MatchRecord (direct source or diary link). */
export function activityIdsForMatch(match: Pick<MatchRecord, 'id'> & { sourceActivityId?: string }, activities: ActivityRecord[]): string[] {
  const ids = new Set<string>();
  if (match.sourceActivityId) ids.add(match.sourceActivityId);
  for (const a of activities || []) {
    if (a.linkedMatchId === match.id) ids.add(a.id);
  }
  return [...ids];
}

/**
 * Photos belonging to a match: either explicitly linked via matchId or attached
 * to the matching diary activity (photo.activityId). Diary-only photos stored as
 * plain strings in activity.photos are merged by callers where desired.
 */
export function photosForMatch(
  photos: PhotoItem[],
  match: Pick<MatchRecord, 'id'> & { sourceActivityId?: string },
  activities: ActivityRecord[],
): PhotoItem[] {
  const actIds = new Set(activityIdsForMatch(match, activities));
  return (photos || [])
    .filter((p) => p.matchId === match.id || (p.activityId && actIds.has(p.activityId)))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function photosForActivity(photos: PhotoItem[], activityId: string): PhotoItem[] {
  return (photos || [])
    .filter((p) => p.activityId === activityId)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/** Finds diary photos (stored as data URLs on activities) not yet present in the gallery. */
export function diaryPhotosNotInGallery(
  activities: ActivityRecord[],
  photos: PhotoItem[],
): { activity: ActivityRecord; src: string }[] {
  const out: { activity: ActivityRecord; src: string }[] = [];
  const seen = new Set<string>();
  for (const act of activities || []) {
    if (!act.photos?.length) continue;
    for (const src of act.photos) {
      if (!src || typeof src !== 'string') continue;
      const token = `${act.id}::${src.slice(0, 120)}::${src.length}`;
      if (seen.has(token)) continue;
      seen.add(token);
      const already = (photos || []).some(
        (p) => p.activityId === act.id && p.src && p.src.length === src.length && p.src.slice(0, 120) === src.slice(0, 120),
      );
      if (!already) out.push({ activity: act, src });
    }
  }
  return out.sort((a, b) => b.activity.date.localeCompare(a.activity.date));
}

export function describeEquipmentLabel(
  kind: 'racket' | 'blade' | 'rubber',
  id: string,
  items: {
    rackets: { id: string; name: string }[];
    blades: { id: string; brand: string; model: string }[];
    rubbers: { id: string; brand: string; model: string }[];
  },
): string {
  if (kind === 'racket') {
    const r = items.rackets.find((x) => x.id === id);
    return r ? `Pálka: ${r.name}` : 'Pálka';
  }
  if (kind === 'blade') {
    const b = items.blades.find((x) => x.id === id);
    return b ? `Drevo: ${b.brand} ${b.model}` : 'Drevo';
  }
  const r = items.rubbers.find((x) => x.id === id);
  return r ? `Poťah: ${r.brand} ${r.model}` : 'Poťah';
}

export function describeMatchLabel(m: MatchRecord): string {
  const res = m.result === 'WIN' ? 'V' : 'P';
  const comp = m.tournamentName || m.leagueName || m.competition || 'Zápas';
  return `${m.date.split('-').reverse().join('.')} · ${m.opponentName} (${res} ${m.score}) · ${comp}`;
}

export function describeActivityLabel(a: ActivityRecord): string {
  const d = (a.date || '').split('-').reverse().join('.');
  const who = a.opponentName || a.title || a.location || a.category;
  return `${d} · ${who}${a.matchScore ? ` (${a.matchResult === 'WIN' ? 'V' : a.matchResult === 'LOSS' ? 'P' : ''} ${a.matchScore})` : ''}`;
}
