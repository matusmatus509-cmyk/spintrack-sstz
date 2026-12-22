import type { ActivityRecord, TeamScheduleMatch } from '../types';
import type {
  ReminderEntry,
  ReminderItem,
  ReminderOverride,
  ReminderPrefs,
} from '../types/hub';
import { normalizeDiaryDate, occurrenceTime } from './diary.ts';
import { localTodayIso } from './performance.ts';

const LEAD_OPTIONS = [0, 15, 30, 60, 120, 180, 360, 720, 1440, 2880];
export const REMINDER_LEAD_OPTIONS = LEAD_OPTIONS;

export function leadMinutesLabel(minutes: number): string {
  if (minutes === 0) return 'V čase začiatku';
  if (minutes < 60) return `${minutes} min pred`;
  if (minutes === 60) return '1 hodinu pred';
  if (minutes < 1440) return `${Math.round(minutes / 60)} hodín pred`;
  if (minutes === 1440) return 'Deň pred';
  return `${Math.round(minutes / 1440)} dni pred`;
}

function toMs(date: string, time: string): number {
  const iso = normalizeDiaryDate(date);
  if (!iso) return NaN;
  const t = /^([01]\d|2[0-3]):[0-5]\d$/.test(time || '') ? time : '09:00';
  return new Date(`${iso}T${t}:00`).getTime();
}

export function buildReminderEntries(
  activities: ActivityRecord[],
  teamSchedule: TeamScheduleMatch[],
  custom: ReminderItem[],
  prefs: ReminderPrefs,
  overrides: Record<string, ReminderOverride>,
): ReminderEntry[] {
  const entries: ReminderEntry[] = [];

  for (const a of activities || []) {
    if (!a.planned) continue;
    if (a.category !== 'tréning' && !prefs.includePlannedEvents) continue;
    const date = normalizeDiaryDate(a.date);
    if (!date) continue;
    const key = `activity:${a.id}`;
    const override = overrides[key] || {};
    const defaultEnabled =
      a.category === 'tréning' ? prefs.autoTrainings : prefs.includePlannedEvents;
    const time = (a.startTime || '').match(/^\d{2}:\d{2}/)?.[0] || '18:00';
    const hasExactTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(a.startTime || '');
    const eventStartMs = toMs(date, time);
    const minutesBefore = override.minutesBefore ?? prefs.defaultLeadMinutes;
    entries.push({
      key,
      source: 'diary',
      kind: a.category === 'tréning' ? 'training' : a.category === 'turnaj' || a.category === 'liga' ? 'match' : 'event',
      title:
        a.title ||
        (a.category === 'tréning'
          ? 'Tréning pri stole'
          : a.opponentName
            ? `Zápas proti ${a.opponentName}`
            : 'Plánovaná aktivita'),
      date,
      time,
      hasExactTime,
      location: a.location || undefined,
      detail:
        a.category === 'tréning'
          ? `${a.durationMinutes || 60} min${a.focusDrills?.length ? ` · ${a.focusDrills.slice(0, 3).join(', ')}` : ''}`
          : [a.leagueName, a.opponentName].filter(Boolean).join(' · '),
      minutesBefore,
      enabled: override.enabled ?? defaultEnabled,
      eventStartMs,
      remindAtMs: eventStartMs - minutesBefore * 60_000,
      activityId: a.id,
      isPlannedActivity: true,
    });
  }

  for (const m of teamSchedule || []) {
    if (m.isPlayed) continue;
    const date = normalizeDiaryDate(m.dateTime);
    if (!date) continue;
    const key = `fixture:${m.id}`;
    const override = overrides[key] || {};
    const exact = occurrenceTime({ date: m.dateTime }).slice(0, 5);
    const time = exact || '18:00';
    const eventStartMs = toMs(date, time);
    const minutesBefore = override.minutesBefore ?? prefs.defaultLeadMinutes;
    entries.push({
      key,
      source: 'sstz',
      kind: 'match',
      title: `${m.homeTeam} – ${m.awayTeam}`,
      date,
      time,
      hasExactTime: Boolean(exact),
      detail: [m.round || 'Ligový zápas SSTZ', m.protocolUrl ? 'Zápis SSTZ' : ''].filter(Boolean).join(' · '),
      minutesBefore,
      enabled: override.enabled ?? prefs.autoSstzMatches,
      eventStartMs,
      remindAtMs: eventStartMs - minutesBefore * 60_000,
    });
  }

  for (const r of custom || []) {
    const date = normalizeDiaryDate(r.date);
    if (!date) continue;
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || '') ? r.time : '18:00';
    const eventStartMs = toMs(date, time);
    const minutesBefore = r.minutesBefore;
    entries.push({
      key: `custom:${r.id}`,
      source: 'custom',
      kind: 'custom',
      title: r.title || 'Pripomienka',
      date,
      time,
      hasExactTime: true,
      location: r.location || undefined,
      detail: r.note || undefined,
      minutesBefore,
      enabled: r.enabled,
      eventStartMs,
      remindAtMs: eventStartMs - minutesBefore * 60_000,
    });
  }

  return entries.sort(
    (a, b) =>
      Number(b.enabled) - Number(a.enabled) ||
      a.eventStartMs - b.eventStartMs ||
      a.key.localeCompare(b.key),
  );
}

/** Reminders due now (from remindAt until 30 min after the event start). */
export function dueRemindersNow(
  entries: ReminderEntry[],
  nowMs: number = Date.now(),
): ReminderEntry[] {
  return entries.filter(
    (e) =>
      e.enabled &&
      e.remindAtMs <= nowMs &&
      e.eventStartMs + 30 * 60_000 >= nowMs &&
      e.eventStartMs >= nowMs - 24 * 3600_000,
  );
}

export function formatCountdown(ms: number): string {
  const abs = Math.abs(ms);
  const minutes = Math.round(abs / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  let text: string;
  if (days >= 2) text = `${days} dni`;
  else if (days === 1) text = hours ? `1 deň ${hours} h` : '1 deň';
  else if (hours >= 1) text = mins ? `${hours} h ${mins} min` : `${hours} hod`;
  else text = `${Math.max(1, minutes)} min`;
  return ms < 0 ? `Pred ${text}` : `Za ${text}`;
}

export function reminderStatusLabel(entry: ReminderEntry, now: Date = new Date()): string {
  const nowMs = now.getTime();
  if (nowMs >= entry.eventStartMs) {
    return nowMs - entry.eventStartMs <= 4 * 3600_000
      ? 'Práve prebieha / končí sa'
      : 'Čas už uplynul';
  }
  return formatCountdown(entry.eventStartMs - nowMs);
}

export function nextSevenDaysCustomDefaults(now: Date = new Date()): {
  date: string;
  time: string;
} {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { date: iso || localTodayIso(now), time: '18:00' };
}
