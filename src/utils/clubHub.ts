import type { ActivityCategory } from "../types";
import type {
  ClubPoll,
  SharedActivityData,
} from "../types/community";

export const ATTENDANCE_OPTIONS = ["Prídem", "Neprídem", "Neviem"] as const;

// PostgREST recognises club_poll_votes as a many-to-many join between club_polls and
// club_poll_options, so embedding options without a hint is ambiguous and the whole
// query is rejected with PGRST201. The explicit foreign-key hint pins the one-to-many
// relationship; without it the club view cannot load and the invite code stays hidden.
export const CLUB_POLL_SELECT =
  "*,options:club_poll_options!poll_id(id,poll_id,label,sort_order),votes:club_poll_votes(poll_id,option_id,voter_id)";

export const ATTENDANCE_LABELS: Record<string, string> = {
  "Prídem": "Ide",
  "Neprídem": "Nejde",
  "Neviem": "Neviem",
};

export interface PollResult {
  optionId: string;
  label: string;
  count: number;
  voterIds: string[];
  share: number; // 0..1 of all voters, for progress bars
}

export interface PollStatus {
  closed: boolean;
  voters: number;
  label: string;
}

// Counts votes per option. Voters are counted once per poll even when a multi-choice
// poll has several answers, so the share column always stays within 0..100 %.
export function pollResults(poll: Pick<ClubPoll, "options" | "votes">): {
  results: PollResult[];
  voters: number;
} {
  const voters = new Set(poll.votes.map((vote) => vote.voter_id));
  const results = [...poll.options]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((option) => {
      const voterIds = poll.votes
        .filter((vote) => vote.option_id === option.id)
        .map((vote) => vote.voter_id);
      return {
        optionId: option.id,
        label: option.label,
        count: voterIds.length,
        voterIds,
        share: voters.size ? voterIds.length / voters.size : 0,
      };
    });
  return { results, voters: voters.size };
}

export function pollStatus(poll: ClubPoll, now = Date.now()): PollStatus {
  const { voters } = pollResults(poll);
  const closed =
    Boolean(poll.closed_at) ||
    (poll.closes_at !== null && new Date(poll.closes_at).getTime() <= now);
  return {
    closed,
    voters,
    label: closed ? "Uzavretá" : poll.closes_at ? `Do ${formatDeadline(poll.closes_at)}` : "Otvorená",
  };
}

export function formatDeadline(iso: string) {
  return new Date(iso).toLocaleString("sk-SK", {
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Bratislava",
  });
}

// The poll a member answered with, if any (single-choice returns its one option).
export function myVote(poll: ClubPoll, userId: string | undefined) {
  if (!userId) return [];
  return poll.votes.filter((vote) => vote.voter_id === userId).map((vote) => vote.option_id);
}

// Attendance polls are ordinary polls linked to a training. The newest one wins.
export function attendancePollFor(polls: ClubPoll[], activityId: string) {
  return polls
    .filter((poll) => poll.activity_id === activityId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}

export function parsePollOptions(text: string) {
  const seen = new Set<string>();
  const options: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const label = line.trim().replace(/\s+/g, " ");
    if (!label) continue;
    const key = label.toLocaleLowerCase("sk");
    if (seen.has(key)) continue;
    seen.add(key);
    options.push(label);
  }
  return options;
}

export const POST_TYPES: ReadonlyArray<{
  value: Extract<ActivityCategory, "tréning" | "turnaj" | "podujatie">;
  label: string;
  hint: string;
}> = [
  { value: "tréning", label: "Tréning", hint: "Pravidelný alebo jednorazový tréning pre partiu." },
  { value: "turnaj", label: "Turnaj", hint: "Turnaj, na ktorý sa chcete prihlásiť alebo ísť spolu." },
  { value: "podujatie", label: "Podujatie", hint: "Iné stretnutie, výlet alebo spoločenská akcia." },
];

// Schedule rows whose start is still ahead (or still running) are "upcoming".
export function isUpcoming(
  row: { activity_date: string; payload: SharedActivityData },
  now = Date.now(),
) {
  const start = new Date(`${row.activity_date}T${row.payload.startTime || "23:59"}`).getTime();
  return start + (row.payload.durationMinutes || 0) * 60000 > now;
}

// What a tournament from the SSTZ list becomes when a member sends it to the club.
export function tournamentClubPayload(event: {
  title: string;
  date: string;
  url?: string;
  registrationUrl?: string;
  categories?: { label: string }[];
}): SharedActivityData {
  const links = [event.registrationUrl, event.url].filter(Boolean);
  const categories = (event.categories || []).map((c) => c.label).filter(Boolean);
  return {
    category: "turnaj",
    date: event.date,
    title: event.title.slice(0, 200),
    publicNote: links.length ? `Prihláška a info: ${links.join(" ")}`.slice(0, 4000) : undefined,
    eventCategory: categories.join(", ").slice(0, 200) || undefined,
    location: "",
    durationMinutes: 0,
    focusDrills: [],
  };
}
