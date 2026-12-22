import type { PlayerSstzRankingsData } from '../types/hub';

/**
 * Loads the official ranking table for a player straight from www.sstz.sk
 * through our backend proxy (rate-limited, cached on the server).
 * Never fabricates numbers on failure – callers should show the error and link.
 */
export async function fetchOfficialSstzRankings(
  registryPlayerId: string,
  signal?: AbortSignal,
): Promise<PlayerSstzRankingsData> {
  const cleanId = String(registryPlayerId || '').trim();
  if (!/^\d+$/.test(cleanId)) {
    throw new Error('Oficiálny rebríček vyžaduje registračné ID hráča zo sstz.sk.');
  }
  const res = await fetch(`/api/sstz/player/${encodeURIComponent(cleanId)}/rankings`, {
    signal,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      (body && typeof body.error === 'string' && body.error) ||
        'Oficiálny rebríček sa teraz nepodarilo načítať zo sstz.sk.',
    );
  }
  if (!body || typeof body !== 'object' || !Array.isArray(body.rankings)) {
    throw new Error('Neplatná odpoveď servera pre rebríčky SSTZ.');
  }
  return body as PlayerSstzRankingsData;
}

export function officialProfileUrl(registryId: string | undefined): string {
  return registryId ? `https://www.sstz.sk/hraci/${registryId}` : 'https://www.sstz.sk/hraci';
}

export function officialRankingsUrl(registryId: string | undefined): string {
  return registryId
    ? `https://www.sstz.sk/hraci/${registryId}/rebricky`
    : 'https://www.sstz.sk/hraci';
}
