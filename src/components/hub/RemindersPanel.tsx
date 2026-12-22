import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, BellRing, CalendarClock, CheckCheck, Plus, Trash2, Trophy, Clock, Edit3, Info } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ActivityRecord, TeamScheduleMatch } from '../../types';
import type { ReminderEntry, ReminderItem } from '../../types/hub';
import { buildReminderEntries, leadMinutesLabel, REMINDER_LEAD_OPTIONS } from '../../utils/reminders';
import { trainingHasEnded } from '../../utils/training';
import { localTodayIso } from '../../utils/performance';
import { AddActivityModal } from '../AddActivityModal';

export function filterDismissedAndEnabled(entries: ReminderEntry[], dismissed: string[]) {
  const dis = new Set(dismissed);
  return entries.filter((e) => e.enabled && !dis.has(e.key));
}

export const RemindersPanel: React.FC<{ onNavigate?: (tab: string) => void }> = ({ onNavigate }) => {
  const {
    activities,
    teamSchedule,
    reminderPrefs,
    updateReminderPrefs,
    reminderOverrides,
    setReminderOverride,
    customReminders,
    addCustomReminder,
    updateCustomReminder,
    deleteCustomReminder,
    dismissedReminders,
    markRemindersDismissed,
    addActivity,
  } = useApp();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [tab, setTab] = useState<'upcoming' | 'all' | 'done'>('upcoming');
  const [completeTarget, setCompleteTarget] = useState<ActivityRecord | null>(null);
  const [editTarget, setEditTarget] = useState<ActivityRecord | null>(null);
  const [notifStatus, setNotifStatus] = useState('');
  const [lastNotifiedText, setLastNotifiedText] = useState('');
  const notifiedRef = useRef<Set<string>>(new Set());

  // Form for custom reminder
  const [customOpen, setCustomOpen] = useState(false);
  const [cTitle, setCTitle] = useState('');
  const [cDate, setCDate] = useState(() => localTodayIso());
  const [cTime, setCTime] = useState('18:00');
  const [cLead, setCLead] = useState(reminderPrefs.defaultLeadMinutes || 120);
  const [cLoc, setCLoc] = useState('');
  const [cNote, setCNote] = useState('');

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const timer = window.setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const entries = useMemo(
    () => buildReminderEntries(activities, teamSchedule, customReminders, reminderPrefs, reminderOverrides),
    [activities, teamSchedule, customReminders, reminderPrefs, reminderOverrides],
  );

  const today = localTodayIso(new Date(nowMs));

  // Live PWA notifications while the app is running. Never asks permission automatically.
  useEffect(() => {
    if (!reminderPrefs.notificationsEnabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const due = entries.filter((e) => {
      if (!e.enabled || dismissedReminders.includes(e.key)) return false;
      if (notifiedRef.current.has(e.key)) return false;
      // Fire when remind time arrived, up to 30 minutes late (so opening the app doesn't spam days-old alerts)
      return e.remindAtMs <= nowMs && e.remindAtMs >= nowMs - 30 * 60_000;
    });
    for (const e of due) {
      notifiedRef.current.add(e.key);
      const body = [
        `${e.date.split('-').reverse().join('.')} o ${e.time}${e.location ? ` · ${e.location}` : ''}`,
        e.detail || '',
      ].filter(Boolean).join(' · ');
      setLastNotifiedText(`${e.title} (${new Date().toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' })})`);
      try {
        if (navigator.serviceWorker?.ready) {
          navigator.serviceWorker.ready
            .then((reg) => reg.showNotification(`SpinTrack: ${e.title}`, {
              body,
              tag: `spintrack-${e.key}`,
              icon: '/icon-192.png',
              badge: '/icon-192.png',
              data: { url: '/' },
            } as NotificationOptions))
            .catch(() => {
              try {
                new Notification(`SpinTrack: ${e.title}`, { body, tag: `spintrack-${e.key}` });
              } catch {
                // Silent fallback (some mobile browsers disallow `new Notification` directly)
              }
            });
        } else {
          new Notification(`SpinTrack: ${e.title}`, { body, tag: `spintrack-${e.key}` });
        }
      } catch {
        // Ignore notification failures without breaking the UI.
      }
    }
  }, [entries, dismissedReminders, reminderPrefs.notificationsEnabled, nowMs]);

  const enableNotifications = async () => {
    if (!('Notification' in window)) {
      setNotifStatus('Tento prehliadač nepodporuje systémové notifikácie. Pripomienky uvidíš stále priamo v aplikácii.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        updateReminderPrefs({ notificationsEnabled: true });
        setNotifStatus('Notifikácie povolené pre toto zariadenie.');
      } else {
        updateReminderPrefs({ notificationsEnabled: false });
        setNotifStatus('Prehliadač notifikácie nepovolil (môžeš to povoliť v nastaveniach stránky v prehliadači).');
      }
    } catch (err) {
      setNotifStatus(err instanceof Error ? err.message : 'Povolenie notifikácií zlyhalo.');
    }
  };

  const disableNotifications = () => {
    updateReminderPrefs({ notificationsEnabled: false });
    setNotifStatus('Notifikácie z tejto appky sú vypnuté. Termíny sú naďalej viditeľné tu v zozname.');
  };

  const customById = useMemo(() => {
    const m = new Map<string, ReminderItem>();
    for (const c of customReminders) m.set(`custom:${c.id}`, c);
    return m;
  }, [customReminders]);

  const fixtureByKey = useMemo(() => {
    const map = new Map<string, TeamScheduleMatch>();
    for (const f of teamSchedule) map.set(`fixture:${f.id}`, f);
    return map;
  }, [teamSchedule]);

  const activityById = useMemo(() => {
    const map = new Map<string, ActivityRecord>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  // Planned trainings that have ended (or planned matches past start time) awaiting completion
  const readyToComplete = useMemo(() => {
    return activities
      .filter((a) => {
        if (!a.planned) return false;
        if (a.category === 'tréning') return trainingHasEnded(a, new Date(nowMs));
        const startMs = new Date(`${a.date}T${a.startTime || '23:59'}:00`).getTime();
        return Number.isFinite(startMs) && startMs <= nowMs;
      })
      .sort((a, b) => `${b.date}${b.startTime || ''}`.localeCompare(`${a.date}${a.startTime || ''}`))
      .slice(0, 10);
  }, [activities, nowMs]);

  const visibleEntries = useMemo(() => {
    const list = entries.filter((e) => {
      if (tab === 'all') return !dismissedReminders.includes(e.key) || e.enabled;
      if (tab === 'done') return dismissedReminders.includes(e.key) || e.eventStartMs < nowMs;
      // upcoming: event not yet over (grace 60 min after start)
      return e.eventStartMs >= nowMs - 60 * 60_000 && !dismissedReminders.includes(e.key);
    });
    return [...list].sort((a, b) => {
      if (tab === 'done') return b.eventStartMs - a.eventStartMs;
      return a.eventStartMs - b.eventStartMs;
    });
  }, [entries, tab, nowMs, dismissedReminders]);

  const setEntryEnabled = useCallback((entry: ReminderEntry, enabled: boolean) => {
    if (entry.source === 'custom') {
      const id = entry.key.slice(7);
      updateCustomReminder(id, { enabled });
    } else {
      setReminderOverride(entry.key, { enabled });
    }
  }, [setReminderOverride, updateCustomReminder]);

  const setEntryLead = useCallback((entry: ReminderEntry, minutesBefore: number) => {
    if (entry.source === 'custom') {
      const id = entry.key.slice(7);
      updateCustomReminder(id, { minutesBefore });
    } else {
      setReminderOverride(entry.key, { minutesBefore });
    }
  }, [setReminderOverride, updateCustomReminder]);

  const relativeDayLabel = (iso: string): string => {
    if (iso === today) return 'Dnes';
    const tomorrow = new Date(`${today}T12:00:00`);
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (iso === tomorrow.toISOString().slice(0, 10)) return 'Zajtra';
    return iso.split('-').reverse().join('.');
  };

  const browserPermLabel = typeof window !== 'undefined' && 'Notification' in window
    ? Notification.permission === 'granted' ? 'povolené prehliadačom'
      : Notification.permission === 'denied' ? 'zablokované v prehliadači' : 'ešte nepožiadané'
    : 'nepodporované prehliadačom';

  const renderEntry = (entry: ReminderEntry) => {
    const isPast = entry.eventStartMs < nowMs;
    const linkedActivity = entry.activityId ? activityById.get(entry.activityId) : undefined;
    const fixture = fixtureByKey.get(entry.key);
    const isDismissed = dismissedReminders.includes(entry.key);
    const minsDiff = Math.round((entry.eventStartMs - nowMs) / 60000);
    const countdown =
      minsDiff < -30
        ? 'Uplynul termín'
        : minsDiff < 60
          ? 'Teraz / do hodiny'
          : minsDiff < 1440
            ? `O ${Math.round(minsDiff / 60)} hod.`
            : `O ${Math.ceil(minsDiff / 1440)} dní`;

    return (
      <article key={entry.key} className={`hub-reminder-item${!entry.enabled || isDismissed ? ' is-muted' : ''}`}>
        <div className="hub-reminder-left">
          <div className={`hub-reminder-icon ${entry.source}`}>
            {entry.kind === 'training' ? <CalendarClock size={20} /> : entry.source === 'sstz' ? <Trophy size={20} /> : <Clock size={20} />}
          </div>
          <div className="hub-grow">
            <div className="hub-reminder-title-line">
              <strong>{entry.title}</strong>
              <span className={`hub-tag ${entry.source}`}>
                {entry.source === 'diary' ? 'Denník' : entry.source === 'sstz' ? 'SSTZ termín' : 'Vlastná'}
              </span>
            </div>
            <p className="hub-reminder-meta">
              <strong>{relativeDayLabel(entry.date)}</strong>
              {entry.hasExactTime ? ` o ${entry.time}` : ` (presný čas nezadaný)`}
              {entry.location ? ` · ${entry.location}` : ''}
              {entry.detail ? ` · ${entry.detail}` : ''}
            </p>
            {!isPast && entry.enabled && !isDismissed && (
              <small className="hub-accent-text">Pripomenutie {entry.minutesBefore === 0 ? 'v čase začiatku' : leadMinutesLabel(entry.minutesBefore).toLowerCase()} · {countdown}</small>
            )}
            {fixture?.protocolUrl && (
              <a href={fixture.protocolUrl} target="_blank" rel="noopener noreferrer" className="hub-muted-text hub-small-note">
                Zápis / detail na SSTZ ↗
              </a>
            )}

            <div className="hub-reminder-controls">
              <label className="hub-inline-toggle">
                <input
                  type="checkbox"
                  checked={entry.enabled}
                  onChange={(e) => setEntryEnabled(entry, e.target.checked)}
                />
                Zapnutá
              </label>
              <select
                value={entry.minutesBefore}
                onChange={(e) => setEntryLead(entry, Number(e.target.value))}
                aria-label={`Kedy pripomenúť: ${entry.title}`}
              >
                {REMINDER_LEAD_OPTIONS.map((m) => (
                  <option key={m} value={m}>{leadMinutesLabel(m)}</option>
                ))}
              </select>

              {linkedActivity && linkedActivity.planned && (
                trainingHasEnded(linkedActivity, new Date(nowMs)) ? (
                  <button type="button" className="btn-primary hub-btn-xs" onClick={() => setCompleteTarget(linkedActivity)}>
                    <CheckCheck size={14} /> Absolvované
                  </button>
                ) : (
                  <button type="button" className="btn-secondary hub-btn-xs" onClick={() => setEditTarget(linkedActivity)}>
                    <Edit3 size={12} /> Upraviť tréning
                  </button>
                )
              )}

              {entry.source === 'custom' ? (
                <>
                  <button
                    type="button"
                    className="btn-secondary hub-btn-xs"
                    onClick={() => {
                      addActivity({
                        date: entry.date,
                        startTime: entry.time,
                        category: 'tréning',
                        planned: true,
                        durationMinutes: 60,
                        focusDrills: [],
                        location: entry.location || '',
                        title: entry.title,
                        privateNote: (customById.get(entry.key)?.note || ''),
                        visibility: 'private',
                        addEquipmentWear: false,
                      });
                    }}
                    title="Vytvorí plánovaný tréning v denníku s rovnakým termínom"
                  >
                    Pridať do denníka
                  </button>
                  <button type="button" className="btn-secondary hub-btn-xs" onClick={() => deleteCustomReminder(entry.key.slice(7))} aria-label={`Zmazať pripomienku ${entry.title}`}>
                    <Trash2 size={13} />
                  </button>
                </>
              ) : (
                !isDismissed && (
                  <button type="button" className="btn-secondary hub-btn-xs" onClick={() => markRemindersDismissed([entry.key])}>
                    Skryť
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="hub-stack">
      {readyToComplete.length > 0 && (
        <section className="glass-panel hub-card hub-due-box">
          <div className="hub-section-head">
            <div>
              <span className="eyebrow">UŽ SA USKUTOČNILO?</span>
              <h3><CheckCheck size={19} /> Plánované tréningy, ktoré už skončili</h3>
            </div>
            <span className="hub-badge is-warn">{readyToComplete.length}</span>
          </div>
          <p className="hub-muted-text">
            Po skončení tréningu ho potvrď ako absolvovaný — doplníš trvanie, údery, postrehy aj fotky. Až potom sa započíta do statistík, cieľov a rebríčka!
          </p>
          <div className="hub-list-stack">
            {readyToComplete.map((a) => (
              <div key={a.id} className="hub-due-row">
                <div>
                  <strong>{a.title || a.location || (a.category === 'tréning' ? 'Naplánovaný tréning' : 'Naplánovaná aktivita')}</strong>
                  <small className="hub-muted-text">
                    {a.date.split('-').reverse().join('.')} {a.startTime ? `o ${a.startTime}` : ''} · {a.durationMinutes || 60} min
                    {a.opponentName ? ` · proti ${a.opponentName}` : ''}
                  </small>
                </div>
                <button type="button" className="btn-primary hub-btn-small" onClick={() => setCompleteTarget(a)}>
                  <CheckCheck size={15} /> Absolvované
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="glass-panel hub-card">
        <div className="hub-section-head">
          <div>
            <span className="eyebrow">PLÁNOVANÉ TRÉNINGY A ZÁPASY</span>
            <h2><Bell size={22} /> Pripomienky</h2>
          </div>
          <div className="hub-inline-meta">
            {reminderPrefs.notificationsEnabled ? <BellRing size={20} className="hub-accent-text" /> : <BellOff size={20} className="hub-muted-text" />}
            {onNavigate && (
              <button type="button" className="btn-secondary hub-btn-small" onClick={() => onNavigate('calendar')}>
                Otvoriť kalendár
              </button>
            )}
          </div>
        </div>

        <div className="hub-notif-box">
          <div className="hub-notif-state">
            <strong>Stav systémových notifikácií:</strong> {browserPermLabel}
          </div>
          <p className="hub-muted-text hub-small-note">
            <Info size={13} style={{ verticalAlign: -2 }} /> <strong>Dôležité obmedzenie:</strong> SpinTrack nemá vlastný push server. Systémové notifikácie prehliadača preto odosielame <strong>iba vtedy, keď máš túto PWA otvorenú</strong> (prípadne v pozadí prehliadača). Keď aplikáciu úplne zavrieš, notifikácia z času pripomienky sama nepríde — ale zoznam pripomienok a termínov je vždy k dispozícii hneď po jej otvorení. Notifikácie nikdy nežiadame automaticky, pýtame si ich len po kliknutí tlačidla.
          </p>
          <div className="hub-actions-row">
            {reminderPrefs.notificationsEnabled && NotificationStateGranted() ? (
              <button type="button" className="btn-secondary" onClick={disableNotifications}>
                <BellOff size={15} /> Vypnúť notifikácie
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={enableNotifications}>
                <Bell size={15} /> Povoliť notifikácie v prehliadači
              </button>
            )}
            <label className="hub-inline-select">
              Predvolené pripomenutie:
              <select value={reminderPrefs.defaultLeadMinutes} onChange={(e) => updateReminderPrefs({ defaultLeadMinutes: Number(e.target.value) })}>
                {REMINDER_LEAD_OPTIONS.map((m) => <option key={m} value={m}>{leadMinutesLabel(m)}</option>)}
              </select>
            </label>
          </div>
          {notifStatus && <p className="hub-muted-text hub-small-note">{notifStatus}</p>}
          {lastNotifiedText && <p className="hub-accent-text hub-small-note">Posledná odoslaná notifikácia: {lastNotifiedText}</p>}
        </div>

        <div className="hub-form-grid hub-top-gap">
          <label className="hub-check-label">
            <input type="checkbox" checked={reminderPrefs.autoTrainings} onChange={(e) => updateReminderPrefs({ autoTrainings: e.target.checked })} />
            Pripomínať automaticky všetky naplánované tréningy z denníka
          </label>
          <label className="hub-check-label">
            <input type="checkbox" checked={reminderPrefs.autoSstzMatches} onChange={(e) => updateReminderPrefs({ autoSstzMatches: e.target.checked })} />
            Pripomínať termíny zo SSTZ rozvrhu môjho tímu ({teamSchedule.filter((m) => !m.isPlayed).length} neodohraných)
          </label>
          <label className="hub-check-label">
            <input type="checkbox" checked={reminderPrefs.includePlannedEvents} onChange={(e) => updateReminderPrefs({ includePlannedEvents: e.target.checked })} />
            Pripomínať aj ostatné plánované zápasy a podujatia z denníka
          </label>
        </div>
      </section>

      <section className="glass-panel hub-card">
        <div className="hub-section-head">
          <h3>Zoznam pripomienok ({visibleEntries.length})</h3>
          <button type="button" className="btn-primary hub-btn-small" onClick={() => setCustomOpen((v) => !v)}>
            <Plus size={15} /> {customOpen ? 'Skryť formulár' : 'Vlastná pripomienka'}
          </button>
        </div>

        <div className="hub-pill-tabs">
          <button type="button" className={tab === 'upcoming' ? 'is-active' : ''} onClick={() => setTab('upcoming')}>Najbližšie</button>
          <button type="button" className={tab === 'all' ? 'is-active' : ''} onClick={() => setTab('all')}>Všetky naplánované</button>
          <button type="button" className={tab === 'done' ? 'is-active' : ''} onClick={() => setTab('done')}>Minulé / skryté</button>
        </div>

        {customOpen && (
          <form
            className="hub-settings-box hub-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cTitle.trim()) return;
              addCustomReminder({
                title: cTitle.trim(),
                date: cDate,
                time: cTime,
                location: cLoc.trim() || undefined,
                note: cNote.trim() || undefined,
                minutesBefore: cLead,
                enabled: true,
              });
              setCTitle('');
              setCNote('');
              setCustomOpen(false);
              setTab('upcoming');
            }}
          >
            <label className="hub-span-2">
              Názov pripomienky (napr. Tréning podania)
              <input value={cTitle} onChange={(e) => setCTitle(e.target.value)} required maxLength={80} />
            </label>
            <label>
              Dátum
              <input type="date" value={cDate} onChange={(e) => setCDate(e.target.value)} required />
            </label>
            <label>
              Čas
              <input type="time" value={cTime} onChange={(e) => setCTime(e.target.value)} required />
            </label>
            <label>
              Kedy pripomenúť
              <select value={cLead} onChange={(e) => setCLead(Number(e.target.value))}>
                {REMINDER_LEAD_OPTIONS.map((m) => <option key={m} value={m}>{leadMinutesLabel(m)}</option>)}
              </select>
            </label>
            <label>
              Miesto (voliteľné)
              <input value={cLoc} onChange={(e) => setCLoc(e.target.value)} placeholder="Sporthall / Športová" />
            </label>
            <label className="hub-span-2">
              Poznámka (voliteľná)
              <input value={cNote} onChange={(e) => setCNote(e.target.value)} placeholder="Napr. zobrať podložku a žlté loptičky" />
            </label>
            <p className="hub-span-2 hub-muted-text hub-small-note">
              Tip: tlačidlom „Pridať do denníka“ pri vlastnej pripomienke vytvoríš rovno aj skutočný plánovaný tréning v kalendári/denníku.
            </p>
            <div className="hub-span-2">
              <button type="submit" className="btn-primary"><Plus size={15} /> Uložiť pripomienku</button>
            </div>
          </form>
        )}

        {visibleEntries.length ? (
          <div className="hub-reminder-list">
            {visibleEntries.map(renderEntry)}
          </div>
        ) : (
          <div className="hub-empty-inline">
            <p className="hub-muted-text">
              V tejto kategórii momentálne žiadne pripomienky nie sú. Naplánuj tréning v cieľoch alebo v kalendári, prípadne si pridaj vlastnú pripomienku vyššie.
            </p>
          </div>
        )}
      </section>

      {/* Complete planned training (or planned match) after it happened */}
      <AddActivityModal
        isOpen={!!completeTarget}
        onClose={() => setCompleteTarget(null)}
        editActivity={completeTarget}
        completePlanned
      />
      <AddActivityModal
        isOpen={!!editTarget}
        onClose={() => setEditTarget(null)}
        editActivity={editTarget}
      />
    </div>
  );
};

function NotificationStateGranted(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
}
