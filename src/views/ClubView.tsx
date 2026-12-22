import {
  ClubInviteForm,
  ClubConnectionsPanel,
} from "../components/ClubConnections";
import type { ClubConnections } from "../hooks/useClubConnections";
import { LocationField } from "../components/LocationField";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { ClubChat } from "../components/club/ClubChat";
import { ClubPolls, PollCard } from "../components/club/ClubPolls";
import { ClubMembers } from "../components/club/ClubMembers";
import {
  ShieldCheck,
  LockKeyhole,
  Plus,
  LogIn,
  RefreshCw,
  CalendarDays,
  CalendarPlus,
  Activity,
  Users,
  ChevronRight,
  MessageSquare,
  MapPin,
  Clock3,
  Trophy,
  BarChart3,
  MessageCircle,
  Trash2,
  Check,
  Camera,
  Save,
  Pencil,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCommunity } from "../context/CommunityContext";
import { useApp } from "../context/AppContext";
import { navigateToAppTab } from "../utils/hubNavigation";
import { supabase } from "../lib/supabase";
import { publicActivity } from "../utils/community";
import { calendarDate } from "../utils/calendar";
import { compareOccurrenceDesc } from "../utils/diary";
import { communityError } from "./CommunityView";
import { ImportSharedActivity } from "../components/ImportSharedActivity";
import { sharedImportData, sharedImportId } from "../utils/sharedImport";
import {
  ATTENDANCE_OPTIONS,
  CLUB_POLL_SELECT,
  POST_TYPES,
  attendancePollFor,
  isUpcoming,
} from "../utils/clubHub";
import type {
  Club,
  ClubMember,
  ClubActivity,
  ClubNote,
  ClubPoll,
} from "../types/community";
import "./ClubHub.css";

const profileFields = "id,display_name,handle,club";
type Section = "schedule" | "polls" | "chat" | "shared" | "members" | "leaderboard";
type PostType = (typeof POST_TYPES)[number]["value"];
const typeLabel: Record<string, string> = {
  tréning: "Tréning",
  turnaj: "Turnaj",
  podujatie: "Podujatie",
  liga: "Liga",
  priatelsky: "Priateľský",
};
const defaults: Record<PostType, { title: string; duration: number; question: string }> = {
  tréning: { title: "Spoločný tréning", duration: 90, question: "Kto ide na tréning?" },
  turnaj: { title: "Turnaj", duration: 480, question: "Ideš na turnaj?" },
  podujatie: { title: "Klubové podujatie", duration: 120, question: "Kto príde?" },
};

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

const startOf = (row: ClubActivity) =>
  `${row.activity_date}T${row.payload.startTime || "23:59"}`;

export function ClubView({
  connections,
  initialClubId,
}: {
  connections: ClubConnections;
  initialClubId?: string;
}) {
  const { user } = useCommunity();
  const { activities, addActivity, rememberLocation } = useApp();
  const [clubs, setClubs] = useState<Club[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [rows, setRows] = useState<ClubActivity[]>([]);
  const [notes, setNotes] = useState<ClubNote[]>([]);
  const [polls, setPolls] = useState<ClubPoll[]>([]);
  const [selected, setSelected] = useState(initialClubId || "");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [entryMode, setEntryMode] = useState<"join" | "create">("join");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [revision, setRevision] = useState(0);
  const [limit, setLimit] = useState(30);
  const [past, setPast] = useState(false);
  const [section, setSection] = useState<Section>(() => {
    try {
      if (sessionStorage.getItem('spintrack_open_club_section') === 'leaderboard') {
        sessionStorage.removeItem('spintrack_open_club_section');
        return 'leaderboard';
      }
    } catch { /* ignore storage */ }
    return "schedule";
  });
  const locked = useRef(false);
  const composerRef = useRef<HTMLDetailsElement>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  // composer state
  const [postType, setPostType] = useState<PostType>("tréning");
  const [tags, setTags] = useState<string[]>([]);
  const [title, setTitle] = useState(defaults.tréning.title);
  const [date, setDate] = useState(() => calendarDate(new Date()));
  const [time, setTime] = useState("18:00");
  const [duration, setDuration] = useState(defaults.tréning.duration);
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [withPoll, setWithPoll] = useState(true);
  const [activityId, setActivityId] = useState("");
  const [memberQuery, setMemberQuery] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileDescription, setProfileDescription] = useState("");
  const [profilePhoto, setProfilePhoto] = useState("");

  useEffect(() => {
    if (initialClubId) setSelected(initialClubId);
  }, [initialClubId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const load = async () => {
      if (!supabase || !user) return;
      try {
        const [groups, people] = await Promise.all([
          supabase.from("clubs").select("*").order("name"),
          supabase
            .from("club_members")
            .select(`*,profile:profiles!user_id(${profileFields})`),
        ]);
        check(groups.error);
        check(people.error);
        if (!active) return;
        const list = (groups.data || []) as Club[];
        setClubs(list);
        setMembers((people.data || []) as unknown as ClubMember[]);
        if (!list.some((c) => c.id === selected)) {
          setSelected(list[0]?.id || "");
          setRows([]);
          setNotes([]);
          setPolls([]);
          setCode("");
          return;
        }
        const today = calendarDate(new Date());
        let postQuery = supabase
          .from("club_activities")
          .select(`*,author:profiles!owner_id(${profileFields})`)
          .eq("club_id", selected)
          .eq("scheduled", section !== "shared" && section !== "leaderboard");
        if (section === "schedule")
          postQuery = past
            ? postQuery.lt("activity_date", today)
            : postQuery.gte("activity_date", today);
        const [posts, codes, pollRows] = await Promise.all([
          section === "schedule" || section === "shared" || section === "leaderboard"
            ? postQuery
                .order("activity_date", {
                  ascending: section === "schedule" && !past,
                })
                .order("id")
                .limit(limit)
            : Promise.resolve({ data: [], error: null }),
          supabase
            .from("club_invite_codes")
            .select("code")
            .eq("club_id", selected)
            .maybeSingle(),
          supabase
            .from("club_polls")
            .select(CLUB_POLL_SELECT)
            .eq("club_id", selected)
            .order("created_at", { ascending: false })
            .limit(100),
        ]);
        check(posts.error);
        check(codes.error);
        const comments = posts.data?.length
          ? await supabase
              .from("club_notes")
              .select(`*,author:profiles!author_id(${profileFields})`)
              .in(
                "activity_id",
                posts.data.map((p) => p.id),
              )
              .order("created_at")
          : { data: [], error: null };
        check(comments.error);
        if (!active) return;
        setRows((posts.data || []) as unknown as ClubActivity[]);
        setNotes((comments.data || []) as unknown as ClubNote[]);
        setPolls((pollRows.data || []) as unknown as ClubPoll[]);
        setCode(codes.data?.code || "");
        // Ankety sú vedľajšou sekciou: ich zlyhanie nesmie zablokovať klub ani pozývací kód.
        setError(
          pollRows.error
            ? communityError(new Error(pollRows.error.message))
            : "",
        );
        setUpdatedAt(new Date());
      } catch (e) {
        if (active) setError(communityError(e));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user?.id, selected, revision, limit, section, past, connections.revision]);

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setRevision((n) => n + 1);
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const reload = () => setRevision((n) => n + 1);

  const run = async (action: () => Promise<void>, success: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      await connections.refresh();
      setMessage(success);
      reload();
    } catch (e) {
      setError(communityError(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const result = await supabase!.rpc(fn, args);
    check(result.error);
    return result.data;
  };

  const club = clubs.find((c) => c.id === selected);
  const roster = members.filter((m) => m.club_id === selected);
  const myRole = roster.find((m) => m.user_id === user?.id)?.role;
  const coach = myRole === "owner" || myRole === "coach";
  const allowedTypes = POST_TYPES.filter((t) => coach || t.value === "turnaj");
  const activeType: PostType = coach ? postType : "turnaj";
  const openPolls = polls.filter((p) => !p.closed_at && (!p.closes_at || new Date(p.closes_at) > new Date())).length;
  const upcomingRows = rows
    .filter((row) => row.scheduled && isUpcoming(row))
    .sort((a, b) => startOf(a).localeCompare(startOf(b)));
  const nextTraining = section === "schedule" && !past ? upcomingRows[0] : undefined;
  const importedIds = new Set(activities.map((a) => a.id));
  const notImported = upcomingRows.filter(
    (row) => !importedIds.has(sharedImportId("club", row.id)),
  );
  const playerStandings = Object.values(rows.filter((row) => !row.scheduled && (row.payload.matchResult === "WIN" || row.payload.matchResult === "LOSS")).reduce<Record<string, { id: string; name: string; played: number; wins: number; losses: number }>>((table, row) => {
    const id = row.owner_id;
    const standing = table[id] || (table[id] = { id, name: row.author?.display_name || "Hráč", played: 0, wins: 0, losses: 0 });
    standing.played += 1;
    if (row.payload.matchResult === "WIN") standing.wins += 1;
    else if (row.payload.matchResult === "LOSS") standing.losses += 1;
    return table;
  }, {})).sort((a, b) => b.wins - a.wins || b.played - a.played || a.name.localeCompare(b.name, "sk"));

  const resetComposer = (type: PostType = postType) => {
    setTags([]);
    setTitle(defaults[type].title);
    setDescription("");
    setDuration(defaults[type].duration);
    setWithPoll(type !== "podujatie");
  };

  const publish = async () => {
    if (section === "shared") {
      const activity = activities.find((a) => a.id === activityId);
      if (!activity) throw new Error("Najprv vyber svoju aktivitu.");
      await rpc("publish_club_activity", {
        p_club: selected,
        p_local_id: activity.id,
        p_payload: publicActivity(activity),
        p_scheduled: false,
        p_tags: tags,
      });
      setTags([]);
      return;
    }
    const id = (await rpc("publish_club_activity", {
      p_club: selected,
      p_local_id: crypto.randomUUID(),
      p_payload: {
        category: activeType,
        date,
        startTime: time || undefined,
        durationMinutes: duration,
        location,
        title,
        publicNote: description,
        focusDrills: [],
      },
      p_scheduled: true,
      p_tags: tags,
    })) as string;
    if (withPoll && activeType !== "podujatie") {
      await rpc("create_club_poll", {
        p_club: selected,
        p_question: defaults[activeType].question,
        p_options: [...ATTENDANCE_OPTIONS],
        p_multiple: false,
        p_closes_at: null,
        p_activity: id,
      });
    }
    rememberLocation(location);
    setTags([]);
  };

  const tagPicker = (
    <fieldset className="club-tags">
      <legend>Označiť členov (voliteľné)</legend>
      {roster
        .filter((m) => m.user_id !== user?.id)
        .map((m) => (
          <label key={m.user_id}>
            <input
              type="checkbox"
              checked={tags.includes(m.user_id)}
              onChange={(e) =>
                setTags((previous) =>
                  e.target.checked
                    ? [...previous, m.user_id]
                    : previous.filter((id) => id !== m.user_id),
                )
              }
            />
            {m.profile.display_name}
          </label>
        ))}
      {roster.length < 2 && <small>Pozvi spoluhráčov cez kód klubu.</small>}
    </fieldset>
  );

  const entryPanel = (
    <details
      className="glass-panel community-card club-entry"
      open={!clubs.length}
    >
      <summary>
        <span className="social-summary-icon">
          <Plus size={19} />
        </span>
        <span>
          {clubs.length ? "Pridať ďalší klub" : "Tvoj klub začína tu"}
          <small>Pripoj sa cez kód alebo vytvor vlastný klub.</small>
        </span>
        <ChevronRight size={18} />
      </summary>
      <div className="social-segments" role="group" aria-label="Pridanie klubu">
        <button
          type="button"
          aria-pressed={entryMode === "join"}
          onClick={() => setEntryMode("join")}
        >
          <LogIn size={16} />
          Mám pozývací kód
        </button>
        <button
          type="button"
          aria-pressed={entryMode === "create"}
          onClick={() => setEntryMode("create")}
        >
          <Plus size={16} />
          Nový klub
        </button>
      </div>
      {entryMode === "create" && (
        <form
          className="community-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const id = await rpc("create_club", { p_name: name.trim() });
              setSelected(id as string);
              setName("");
            }, "Klub bol vytvorený. Pozvi členov pomocou kódu.");
          }}
        >
          <label>
            Názov nového klubu
            <input
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className="btn-primary" disabled={busy}>
            Vytvoriť klub
          </button>
        </form>
      )}
      {entryMode === "join" && (
        <form
          className="community-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const id = await rpc("join_club", { p_code: joinCode.trim() });
              setSelected(id as string);
              setJoinCode("");
            }, "Si členom klubu.");
          }}
        >
          <label>
            Pozývací kód od zakladateľa
            <input
              required
              maxLength={32}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              autoCapitalize="none"
            />
          </label>
          <button className="btn-secondary" disabled={busy}>
            Pridať sa ku klubu
          </button>
        </form>
      )}
    </details>
  );

  const sections: ReadonlyArray<{ id: Section; label: string; Icon: typeof CalendarDays; count?: number }> = [
    { id: "schedule", label: "Rozpis", Icon: CalendarDays, count: upcomingRows.length },
    { id: "polls", label: "Ankety", Icon: BarChart3, count: openPolls },
    { id: "chat", label: "Chat", Icon: MessageCircle },
    { id: "shared", label: "Z denníka", Icon: Activity },
    { id: "leaderboard", label: "Rebríček", Icon: Trophy },
    { id: "members", label: "Členovia", Icon: Users, count: roster.length },
  ];

  const renderSchedulePost = (row: ClubActivity) => {
    const isType = (row.payload.category || "tréning") as string;
    const poll = attendancePollFor(polls, row.id);
    const upcoming = isUpcoming(row);
    const rowNotes = notes.filter((n) => n.activity_id === row.id);
    const imported = importedIds.has(sharedImportId("club", row.id));
    return (
      <article
        id={`club-post-${row.id}`}
        className={`glass-panel club-post club-post-${isType}`}
        key={row.id}
      >
        <header className="club-post-head">
          <span className="club-post-type">{typeLabel[isType] || "Akcia"}</span>
          <time className="club-post-date">
            {new Date(`${row.activity_date}T12:00:00`).toLocaleDateString("sk-SK", {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
            {row.payload.startTime && ` · ${row.payload.startTime.slice(0, 5)}`}
          </time>
          {!upcoming && <span className="club-post-past">Minulé</span>}
        </header>
        <h3 className="club-post-title">{row.payload.title || typeLabel[isType] || "Akcia"}</h3>
        <div className="club-post-meta">
          {!!row.payload.durationMinutes && (
            <span>
              <Clock3 size={14} /> {row.payload.durationMinutes} min
            </span>
          )}
          {row.payload.location && (
            <span>
              <MapPin size={14} /> {row.payload.location}
            </span>
          )}
          <span>
            <PlayerAvatar name={row.author.display_name} /> {row.author.display_name}
          </span>
        </div>
        {row.payload.publicNote && <p className="club-post-note">{row.payload.publicNote}</p>}
        {!!row.tagged_ids.length && (
          <p className="club-post-tags">
            Označení:{" "}
            {row.tagged_ids
              .map((id) => roster.find((m) => m.user_id === id)?.profile.display_name || "Bývalý člen")
              .join(", ")}
          </p>
        )}

        {poll ? (
          <PollCard
            compact
            poll={poll}
            roster={roster}
            userId={user!.id}
            canManage={coach}
            onChanged={reload}
          />
        ) : (
          coach &&
          upcoming && (
            <button
              type="button"
              className="club-attendance-create"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await rpc("create_club_poll", {
                    p_club: selected,
                    p_question: defaults[isType as PostType]?.question || "Kto ide?",
                    p_options: [...ATTENDANCE_OPTIONS],
                    p_multiple: false,
                    p_closes_at: null,
                    p_activity: row.id,
                  });
                }, "Anketa o účasti je zverejnená.")
              }
            >
              <BarChart3 size={15} /> Otvoriť anketu „Kto ide?“
            </button>
          )
        )}

        <div className="club-post-actions">
          {!(row.owner_id === user!.id && activities.some((a) => a.id === row.local_id)) && (
            <ImportSharedActivity source="club" sourceId={row.id} data={row.payload} />
          )}
        </div>

        <details className="club-feedback">
          <summary>
            <MessageSquare size={16} /> Rady trénera{" "}
            <span className="social-inline-count">{rowNotes.length}</span>
            <ChevronRight size={16} />
          </summary>
          {rowNotes.map((n) => (
            <div className="club-note" key={n.id}>
              <strong>{n.author.display_name}</strong>
              <small>{new Date(n.created_at).toLocaleString("sk-SK")}</small>
              <p>{n.body}</p>
              {n.author_id === user!.id && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await supabase!.from("club_notes").delete().eq("id", n.id);
                      check(result.error);
                    }, "Poznámka bola odstránená.")
                  }
                >
                  Odstrániť poznámku
                </button>
              )}
            </div>
          ))}
          {!rowNotes.length && (
            <p className="practice-muted">Zatiaľ bez poznámky. Tréner sem môže pridať tip na ďalší tréning.</p>
          )}
          {coach && (
            <form
              className="community-form"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const result = await supabase!
                    .from("club_notes")
                    .insert({ activity_id: row.id, body: noteDrafts[row.id]?.trim() });
                  check(result.error);
                  setNoteDrafts((p) => ({ ...p, [row.id]: "" }));
                }, "Poznámka trénera bola pridaná.");
              }}
            >
              <label>
                Poznámka k aktivite
                <textarea
                  required
                  maxLength={4000}
                  value={noteDrafts[row.id] || ""}
                  onChange={(e) => setNoteDrafts((p) => ({ ...p, [row.id]: e.target.value }))}
                />
              </label>
              <button className="btn-secondary" disabled={busy || !noteDrafts[row.id]?.trim()}>
                Pridať poznámku
              </button>
            </form>
          )}
        </details>
        {(row.owner_id === user!.id || myRole === "owner") && (
          <button
            className="text-button club-post-delete"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Odstrániť z klubu? Už importované kópie zostanú v kalendári členov."))
                void run(async () => {
                  await rpc("delete_club_activity", { p_activity: row.id });
                }, "Aktivita bola odstránená z klubu.");
            }}
          >
            <Trash2 size={14} /> Odstrániť z klubu
          </button>
        )}
        {imported && (
          <small className="club-post-imported">
            <Check size={13} /> Máš v kalendári
          </small>
        )}
      </article>
    );
  };

  const schedule = (
    <>
      <>
        <details ref={composerRef} className="glass-panel community-card club-composer">
          <summary>
            <span className="social-summary-icon">
              <Plus size={20} />
            </span>
            <span>
              {section === "schedule" && coach ? "Pridať do rozpisu" : "Pridať turnaj do rozpisu"}
              <small>
                {coach
                  ? "Tréning, turnaj alebo podujatie. Hneď môžeš otvoriť anketu, kto ide."
                  : "Pošli spoluhráčom turnaj, na ktorý ideš."}
              </small>
            </span>
            <ChevronRight size={18} />
          </summary>
          <form
            className="community-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(publish, activeType === "turnaj" ? "Turnaj je v rozpise klubu." : "Pridané do rozpisu klubu.");
            }}
          >
            <div className="club-type-picker" role="group" aria-label="Typ akcie">
              {allowedTypes.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={activeType === t.value}
                  onClick={() => {
                    setPostType(t.value);
                    resetComposer(t.value);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <small className="club-type-hint">
              {POST_TYPES.find((t) => t.value === activeType)?.hint}
            </small>
            <label>
              Názov
              <input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <div className="club-form-row">
              <label>
                Dátum
                <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label>
                Čas
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </label>
            </div>
            <label>
              Trvanie (minúty)
              <input
                type="number"
                required
                min={1}
                max={1440}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </label>
            <LocationField value={location} onChange={setLocation} />
            <label>
              {activeType === "tréning" ? "Náplň tréningu" : "Info, adresa alebo odkaz na prihlášku"}
              <textarea maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            {activeType !== "podujatie" && (
              <label className="club-check">
                <input type="checkbox" checked={withPoll} onChange={(e) => setWithPoll(e.target.checked)} />
                Pridať anketu „{defaults[activeType].question}“ (Idem / Neidem / Neviem)
              </label>
            )}
            {tagPicker}
            <button className="btn-primary" disabled={busy}>
              {activeType === "turnaj" ? "Pridať turnaj do rozpisu" : "Pridať do rozpisu"}
            </button>
          </form>
        </details>
      </>

      <div className="club-schedule-tools">
        <div className="social-segments club-period" role="group" aria-label="Obdobie rozpisu">
          {([false, true] as const).map((value) => (
            <button
              key={String(value)}
              aria-pressed={past === value}
              onClick={() => {
                setPast(value);
                setRows([]);
                setLimit(30);
              }}
            >
              {value ? "Minulé" : "Nadchádzajúce"}
            </button>
          ))}
        </div>
        {!past && notImported.length > 0 && (
          <button
            type="button"
            className="btn-secondary club-bulk-import"
            disabled={busy}
            onClick={() => {
              notImported.forEach((row) =>
                addActivity(sharedImportData(row.payload), sharedImportId("club", row.id)),
              );
              setMessage(
                `Do kalendára pridané: ${notImported.length} ${notImported.length === 1 ? "akcia" : "akcie"}. Sú ako plány, po absolvovaní ich označ v denníku.`,
              );
            }}
          >
            <CalendarPlus size={17} />
            Všetky nadchádzajúce do kalendára ({notImported.length})
          </button>
        )}
      </div>

      {!past && nextTraining && !loading && (
        <section className="club-next-training" aria-label="Najbližšie v klube">
          <div className="club-next-top">
            <span>
              <CalendarDays size={15} /> NAJBLIŽŠIE V KLUBE
            </span>
            <span>
              {new Date(`${nextTraining.activity_date}T12:00:00`).toLocaleDateString("sk-SK", {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
            </span>
          </div>
          <p className="club-next-title">
            {nextTraining.payload.title || "Spoločný tréning"}
          </p>
          <div className="club-next-meta">
            {nextTraining.payload.startTime && (
              <span>
                <Clock3 size={15} />
                {nextTraining.payload.startTime.slice(0, 5)}
                {nextTraining.payload.durationMinutes ? ` · ${nextTraining.payload.durationMinutes} min` : ""}
              </span>
            )}
            {nextTraining.payload.location && (
              <span>
                <MapPin size={15} />
                {nextTraining.payload.location}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              document
                .getElementById(`club-post-${nextTraining.id}`)
                ?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
          >
            Zobraziť <ChevronRight size={17} />
          </button>
        </section>
      )}

      {loading && <p role="status">Načítavam rozpis…</p>}
      {!loading && !rows.length && (
        <section className="glass-panel community-empty">
          <span className="social-empty-icon">
            <CalendarDays size={28} />
          </span>
          <h3>{past ? "Zatiaľ žiadne minulé akcie" : "Rozpis je zatiaľ prázdny"}</h3>
          <p>
            {coach
              ? "Pridaj tréning alebo turnaj. Členovia uvidia termín a môžu sa prihlásiť do ankety."
              : "Tréner sem pridá spoločné tréningy. Turnaje môžeš pridať aj ty."}
          </p>
        </section>
      )}
      {[...rows]
        .sort((a, b) => {
          const byStart = startOf(a).localeCompare(startOf(b));
          return past ? -byStart : byStart;
        })
        .map(renderSchedulePost)}
      {rows.length >= limit && (
        <button className="btn-secondary" disabled={loading} onClick={() => setLimit((n) => n + 30)}>
          Načítať ďalšie
        </button>
      )}
    </>
  );

  const shared = (
    <>
      <details ref={composerRef} className="glass-panel community-card club-composer">
        <summary>
          <span className="social-summary-icon">
            <Plus size={20} />
          </span>
          <span>
            Zdieľať aktivitu z denníka
            <small>Podeľ sa o tréning alebo zápas s partiou.</small>
          </span>
          <ChevronRight size={18} />
        </summary>
        <form
          className="community-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(publish, "Aktivita bola zdieľaná s klubom.");
          }}
        >
          <label>
            Aktivita z môjho denníka
            <select required value={activityId} onChange={(e) => setActivityId(e.target.value)}>
              <option value="">Vyber aktivitu</option>
              {activities
                .filter((a) => a.date)
                .map((a) => (
                  <option value={a.id} key={a.id}>
                    {a.date} · {a.title || a.category}
                    {a.planned ? " (plán)" : ""}
                  </option>
                ))}
            </select>
            <small>
              Zdieľa sa dátum, náplň a verejná poznámka. Opätovné zdieľanie tej istej aktivity ju aktualizuje.
            </small>
          </label>
          {tagPicker}
          <button className="btn-primary" disabled={busy}>
            Zdieľať s klubom
          </button>
        </form>
      </details>
      {!loading && !rows.length && (
        <section className="glass-panel community-empty">
          <span className="social-empty-icon">
            <Activity size={28} />
          </span>
          <h3>Zatiaľ žiadne zdieľané aktivity</h3>
          <p>Vyber aktivitu zo svojho denníka a zdieľaj ju s klubom.</p>
        </section>
      )}
      {[...rows]
        .sort((a, b) => compareOccurrenceDesc({ id: a.id, ...a.payload }, { id: b.id, ...b.payload }))
        .map((row) => (
          <article className="glass-panel community-card club-post" key={row.id}>
            <div className="community-person">
              <PlayerAvatar name={row.author.display_name} />
              <div>
                <strong>{row.author.display_name}</strong>
                <small>Zdieľa s klubom</small>
              </div>
            </div>
            <p className="club-post-title">{row.payload.title || typeLabel[row.payload.category] || "Aktivita"}</p>
            <p className="club-post-meta">
              <span>{row.activity_date}</span>
              {row.payload.location && (
                <span>
                  <MapPin size={14} /> {row.payload.location}
                </span>
              )}
            </p>
            {row.payload.publicNote && <p className="club-post-note">{row.payload.publicNote}</p>}
            {(row.owner_id === user!.id || myRole === "owner") && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Odstrániť aktivitu z klubu?"))
                    void run(async () => {
                      await rpc("delete_club_activity", { p_activity: row.id });
                    }, "Aktivita bola odstránená z klubu.");
                }}
              >
                Odstrániť z klubu
              </button>
            )}
          </article>
        ))}
    </>
  );

  return (
    <section className="club-view club-hub">
      <ClubConnectionsPanel connection={connections} />
      {!clubs.length && !loading && (
        <div className="club-welcome">
          <span className="club-welcome-icon">
            <ShieldCheck size={32} />
          </span>
          <h3>Každá partia potrebuje svoj klub.</h3>
          <p>Tréningy, ankety, chat a členovia na jednom mieste.</p>
        </div>
      )}
      {!club && loading && (
        <div className="social-loading" role="status">
          <RefreshCw size={19} className="sync-spinner" />
          <span>Načítavam tvoje kluby…</span>
        </div>
      )}
      {!club && !loading && entryPanel}
      {error && (
        <div role="alert" className="community-error">
          <p>{error}</p>
          <button
            className="text-button"
            disabled={loading || busy}
            onClick={() => {
              reload();
              void connections.refresh();
            }}
          >
            Skúsiť znova
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="community-message">
          {message}
        </p>
      )}
      {clubs.length > 1 && (
        <label className="community-form club-switcher">
          Tvoj klub
          <select
            value={selected}
            disabled={busy}
            onChange={(e) => {
              setSelected(e.target.value);
              setRows([]);
              setNotes([]);
              setPolls([]);
              setCode("");
              setTags([]);
              setMemberQuery("");
              setLimit(30);
              setMessage("");
            }}
          >
            {clubs.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {club && (
        <>
          <header className="club-hero">
            <span className="club-hero-logo">
              <ShieldCheck size={26} />
            </span>
            <div className="club-hero-text">
              <span className="social-eyebrow">
                <LockKeyhole size={11} /> SÚKROMNÝ KLUB
              </span>
              <h2>{club.name}</h2>
              <small>
                {roster.length} členov · {myRole === "owner" ? "Zakladateľ" : myRole === "coach" ? "Tréner" : "Hráč"}
              </small>
            </div>
            <button className="social-icon-button" aria-label="Obnoviť klub" disabled={loading || busy} onClick={() => { reload(); void connections.refresh(); }}>
              <RefreshCw size={18} />
            </button>
          </header>
          <section className="club-profile-card" aria-label="Profil klubu">
            <div className="club-profile-cover">
              {club.photo_url ? <img src={club.photo_url} alt={`Profilová fotka klubu ${club.name}`} /> : <span><ShieldCheck size={36} /></span>}
            </div>
            <div className="club-profile-copy">
              <span className="social-eyebrow">PROFIL KLUBU</span>
              {editingProfile ? (
                <>
                  <textarea aria-label="Popis klubu" maxLength={500} placeholder="Čím je váš klub výnimočný? Pridaj krátky popis…" value={profileDescription} onChange={(e) => setProfileDescription(e.target.value)} />
                  <label className="club-photo-picker"><Camera size={16} /> {profilePhoto ? "Fotka vybraná" : "Pridať profilovú fotku"}<input type="file" accept="image/*" onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (!file.type.startsWith("image/") || file.size > 2_000_000) { setError("Vyber obrázok do 2 MB."); return; }
                    const reader = new FileReader();
                    reader.onload = () => setProfilePhoto(String(reader.result));
                    reader.readAsDataURL(file);
                  }} /></label>
                  <div className="club-profile-actions">
                    <button className="btn-primary" type="button" disabled={busy} onClick={() => void run(async () => {
                      if (!supabase) throw new Error("Komunita nie je dostupná.");
                      const result = await supabase.from("clubs").update({ description: profileDescription.trim(), photo_url: profilePhoto }).eq("id", club.id);
                      check(result.error);
                      setEditingProfile(false);
                      await reload();
                    }, "Profil klubu bol aktualizovaný.")}><Save size={15} /> Uložiť profil</button>
                    <button className="btn-secondary" type="button" onClick={() => setEditingProfile(false)}>Zrušiť</button>
                  </div>
                </>
              ) : (
                <p>{club.description || "Pridajte krátky popis, aby ostatní členovia lepšie spoznali váš klub."}</p>
              )}
            </div>
            {myRole === "owner" && !editingProfile && <button className="social-icon-button club-profile-edit" aria-label="Upraviť profil klubu" onClick={() => { setProfileDescription(club.description || ""); setProfilePhoto(club.photo_url || ""); setEditingProfile(true); }}><Pencil size={16} /></button>}
          </section>
          <div className="club-stats" role="list" aria-label="Prehľad klubu">
            <span role="listitem"><CalendarDays size={15} /> {upcomingRows.length} nadchádzajúcich</span>
            <span role="listitem"><BarChart3 size={15} /> {openPolls} otvorených ankiet</span>
            <span role="listitem"><Trophy size={15} /> {coach ? "Môžeš spravovať klub" : "Člen klubu"}</span>
          </div>
          <p className="club-update-time" role="status">
            {loading
              ? "Obnovujem klub…"
              : updatedAt
                ? `Aktualizované ${updatedAt.toLocaleTimeString("sk-SK", { hour: "2-digit", minute: "2-digit" })}`
                : ""}
          </p>
          <nav className="club-section-nav" aria-label="Sekcie klubu">
            {sections.map(({ id, label, Icon, count }) => (
              <button
                key={id}
                type="button"
                aria-pressed={section === id}
                onClick={() => {
                  setSection(id);
                  setRows([]);
                  setLimit(30);
                  setMessage("");
                }}
              >
                <Icon size={17} />
                <span>{label}</span>
                {!!count && <span className="social-count">{count}</span>}
              </button>
            ))}
          </nav>

          {section === "schedule" && (
            <>
              {schedule}
            </>
          )}
          {section === "shared" && shared}
          {section === "leaderboard" && (
            <section className="club-leaderboard">
              <header><span className="club-leaderboard-icon"><Trophy size={22} /></span><div><span className="social-eyebrow">KLUBOVÁ SÚŤAŽ</span><h3>Rebríček hráčov</h3><p>Body sa počítajú z výhier v zápasoch zdieľaných s klubom.</p></div></header><div style={{ padding: '0 0 6px', display: 'flex', justifyContent: 'flex-end' }}><button type="button" className="text-button" onClick={() => navigateToAppTab('leaderboard')}><Trophy size={15} /> Porovnať sa aj so súpermi mimo klubu a oficiálnymi bodmi SSTZ</button></div>
              {loading ? <p role="status">Načítavam výsledky…</p> : playerStandings.length ? <ol>{playerStandings.map((player, index) => <li key={player.id}><span className="club-rank">{index + 1}</span><PlayerAvatar name={player.name} /><strong>{player.name}</strong><span className="club-record">{player.wins} výh. · {player.losses} preh.</span><b>{player.wins} <small>VÝHIER</small></b></li>)}</ol> : <div className="club-leaderboard-empty"><Trophy size={27} /><strong>Prvý zápas čaká na vás</strong><p>Zdieľajte výsledky zápasov z denníka a vytvorte klubový rebríček.</p><button type="button" className="btn-primary" onClick={() => setSection("shared")}>Zdieľať aktivitu</button></div>}
              {!loading && playerStandings.length > 0 && <p className="club-leaderboard-footnote">Započítané zápasy: {playerStandings.reduce((total, player) => total + player.played, 0)} · Zdieľané iba v tomto klube</p>}
            </section>
          )}
          {section === "polls" && (
            <ClubPolls
              clubId={selected}
              polls={polls}
              roster={roster}
              userId={user!.id}
              canManage={coach}
              onChanged={() => {
                setMessage("");
                reload();
              }}
            />
          )}
          {section === "chat" && (
            <ClubChat clubId={selected} userId={user!.id} isOwner={myRole === "owner"} />
          )}
          {section === "members" && (
            <>
              {coach && <ClubInviteForm clubId={selected} connection={connections} />}
              <ClubMembers
                clubId={selected}
                clubName={club.name}
                roster={roster}
                myRole={myRole}
                userId={user!.id}
                inviteCode={code}
                onChanged={(success) => {
                  setMessage(success);
                  setError("");
                  reload();
                  void connections.refresh();
                }}
                onLeft={() => setSelected("")}
              />
            </>
          )}
        </>
      )}
      {club && entryPanel}
      <div className="social-privacy-note">
        <LockKeyhole size={16} />
        <p>
          Čo sa deje v klube, vidia iba jeho členovia. Priatelia vidia názov klubu a tvoju rolu. Tvoje súkromné poznámky a fotky zostávajú v denníku.
        </p>
      </div>
    </section>
  );
}
