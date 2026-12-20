import type { ActivityRecord } from "./index";
export interface PlayerProfile {
  id: string;
  display_name: string;
  handle: string;
  club: string;
}
export type SharedActivityData = Pick<
  ActivityRecord,
  | "category"
  | "date"
  | "durationMinutes"
  | "focusDrills"
  | "location"
  | "startTime"
  | "title"
  | "publicNote"
  | "opponentName"
  | "matchScore"
  | "matchResult"
  | "leagueName"
  | "teamHome"
  | "teamAway"
  | "round"
  | "eventCategory"
  | "placing"
  | "eventResult"
>;
export interface SharedActivity {
  id: string;
  owner_id: string;
  local_id: string;
  visibility: ActivityRecord["visibility"];
  activity_date: string;
  created_at: string;
  payload: SharedActivityData;
  author: PlayerProfile;
}
export interface FriendRequest {
  id: string;
  requester_id: string;
  recipient_id: string;
  status: "pending" | "accepted";
  requester: PlayerProfile;
  recipient: PlayerProfile;
}
export interface ActivityInvitation {
  id: string;
  activity_id: string;
  recipient_id: string;
  status: "pending" | "accepted" | "declined";
  activity: SharedActivity | null;
}
export interface CalendarEntry {
  id: string;
  source_activity_id: string | null;
  activity_date: string;
  data: SharedActivityData & { authorName: string };
}

export interface Club { id: string; name: string; owner_id: string; description?: string; photo_url?: string }
export interface ClubMember {
  club_id: string; user_id: string; role: 'owner' | 'coach' | 'player'; profile: PlayerProfile;
}
export interface ClubActivity {
  id: string; club_id: string; owner_id: string; local_id: string; activity_date: string;
  scheduled: boolean; tagged_ids: string[]; payload: SharedActivityData; author: PlayerProfile;
}
export interface ClubNote { id: string; activity_id: string; author_id: string; body: string; created_at: string; author: PlayerProfile }

export interface ClubPollOption { id: string; poll_id: string; label: string; sort_order: number }
export interface ClubPollVote { poll_id: string; option_id: string; voter_id: string }
export interface ClubPoll {
  id: string;
  club_id: string;
  author_id: string;
  activity_id: string | null;
  question: string;
  multiple: boolean;
  closes_at: string | null;
  closed_at: string | null;
  created_at: string;
  options: ClubPollOption[];
  votes: ClubPollVote[];
}
export interface ClubMessage {
  id: string;
  club_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author: PlayerProfile;
}
