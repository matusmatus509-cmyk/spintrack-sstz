import {
  Copy,
  GraduationCap,
  LogOut,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  UserMinus,
  Users,
} from "lucide-react";
import { useState } from "react";
import { supabase } from "../../lib/supabase";
import type { ClubMember } from "../../types/community";
import { communityError } from "../../views/CommunityView";
import { PlayerAvatar } from "../PlayerAvatar";

const roleLabel = {
  owner: "Zakladateľ",
  coach: "Tréner",
  player: "Hráč",
} as const;
const searchKey = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("sk");

export function ClubMembers({
  clubId,
  clubName,
  roster,
  myRole,
  userId,
  inviteCode,
  onChanged,
  onLeft,
}: {
  clubId: string;
  clubName: string;
  roster: ClubMember[];
  myRole?: ClubMember["role"];
  userId: string;
  inviteCode: string;
  onChanged: (message: string) => void;
  onLeft: () => void;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const isOwner = myRole === "owner";

  const rpc = async (fn: string, args: Record<string, unknown>) => {
    if (!supabase) throw new Error("Komunita nie je pripojená.");
    const result = await supabase.rpc(fn, args);
    if (result.error) throw new Error(result.error.message);
    return result.data;
  };

  const run = async (action: () => Promise<void>, success: string) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged(success);
      return true;
    } catch (e) {
      setError(communityError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const setRole = (member: ClubMember, role: "coach" | "player") =>
    run(
      () => rpc("manage_club_member", { p_club: clubId, p_user: member.user_id, p_role: role }).then(() => undefined),
      role === "coach"
        ? `${member.profile.display_name} je teraz tréner.`
        : `${member.profile.display_name} je teraz hráč.`,
    );

  const remove = (member: ClubMember) => {
    if (!window.confirm(`Odobrať ${member.profile.display_name} z klubu?`)) return;
    void run(
      () => rpc("manage_club_member", { p_club: clubId, p_user: member.user_id, p_role: "remove" }).then(() => undefined),
      "Člen bol odobratý.",
    );
  };

  const leave = () => {
    if (!window.confirm("Opustiť klub? Tvoje zdieľané aktivity zostanú v klube.")) return;
    void run(
      () => rpc("manage_club_member", { p_club: clubId, p_user: userId, p_role: "remove" }).then(() => undefined),
      "Opustil si klub.",
    ).then((ok) => {
      if (ok) onLeft();
    });
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Kód sa nepodarilo skopírovať. Vyber ho ručne.");
    }
  };

  const coaches = roster.filter((m) => m.role === "coach" || m.role === "owner");
  const players = roster.filter((m) => m.role === "player");
  const matches = (m: ClubMember) =>
    searchKey(m.profile.display_name + " " + m.profile.handle).includes(searchKey(query));

  const row = (member: ClubMember) => {
    const isMe = member.user_id === userId;
    const isCoach = member.role === "coach";
    const isFounder = member.role === "owner";
    return (
      <article className="club-member" key={member.user_id}>
        <PlayerAvatar name={member.profile.display_name} />
        <div className="club-member-info">
          <strong>
            {member.profile.display_name}
            {isMe && <span className="social-you">Ty</span>}
          </strong>
          <small>
            @{member.profile.handle} · <span className={`club-role club-role-${member.role}`}>{roleLabel[member.role]}</span>
          </small>
        </div>
        {isOwner && !isFounder && (
          <div className="club-member-actions">
            <button
              type="button"
              className={`club-coach-toggle${isCoach ? " is-on" : ""}`}
              aria-pressed={isCoach}
              disabled={busy}
              onClick={() => void setRole(member, isCoach ? "player" : "coach")}
              aria-label={`${isCoach ? "Odobrať trénera" : "Spraviť trénerom"}: ${member.profile.display_name}`}
            >
              <GraduationCap size={15} />
              {isCoach ? "Tréner" : "Spraviť trénerom"}
            </button>
            <button
              type="button"
              className="club-member-remove"
              disabled={busy}
              aria-label={`Odobrať ${member.profile.display_name}`}
              onClick={() => remove(member)}
            >
              <UserMinus size={15} />
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <section className="club-members" aria-label="Členovia a tréneri">
      {isOwner && (
        <section className="glass-panel club-invite-card">
          <header>
            <span className="club-section-icon">
              <Share2 size={18} />
            </span>
            <div>
              <h3>Pozvať do klubu</h3>
              <small>Pošli kód spoluhráčom. Pridajú sa ako hráči a ty im potom dáš rolu trénera.</small>
            </div>
          </header>
          <div className="club-invite-code">
            <span>Pozývací kód</span>
            <code>{inviteCode || "Načítavam kód…"}</code>
          </div>
          <div className="club-invite-actions">
            <button type="button" className="btn-primary" disabled={!inviteCode || busy} onClick={() => void copyCode()}>
              <Copy size={16} />
              {copied ? "Skopírované" : "Kopírovať kód"}
            </button>
            {typeof navigator.share === "function" && (
              <button
                type="button"
                className="btn-secondary"
                disabled={!inviteCode || busy}
                onClick={async () => {
                  try {
                    await navigator.share({
                      title: clubName,
                      text: `Pridaj sa k nám do klubu ${clubName} v SpinTrack. Pozývací kód: ${inviteCode}`,
                    });
                  } catch (cause) {
                    if (!(cause instanceof DOMException && cause.name === "AbortError"))
                      setError("Kód môžeš skopírovať a poslať spoluhráčom.");
                  }
                }}
              >
                <Share2 size={16} />
                Zdieľať
              </button>
            )}
          </div>
          <button
            type="button"
            className="text-button"
            disabled={busy || !inviteCode}
            onClick={() => {
              if (window.confirm("Nový kód? Starý prestane platiť a nikto sa ním už nepridá."))
                void run(() => rpc("rotate_club_code", { p_club: clubId }).then(() => undefined), "Nový kód je pripravený. Starý už neplatí.");
            }}
          >
            <RefreshCw size={14} /> Obnoviť pozývací kód
          </button>
        </section>
      )}

      {error && (
        <p role="alert" className="community-error">
          {error}
        </p>
      )}

      <div className="club-members-head">
        <h3>
          <ShieldCheck size={18} /> Tréneri a zakladateľ
        </h3>
        <span className="social-inline-count">{coaches.length}</span>
      </div>
      <div className="club-member-list">
        {coaches.filter(matches).map(row)}
        {!coaches.length && <p className="practice-muted">Zatiaľ bez trénera.</p>}
        {isOwner && (
          <p className="club-members-hint">
            Tréneri zakladajú tréningy, ankety a píšu rady. Zmenu rolí vidí len zakladateľ.
          </p>
        )}
      </div>

      <div className="club-members-head">
        <h3>
          <Users size={18} /> Hráči
        </h3>
        <span className="social-inline-count">{players.length}</span>
      </div>
      <label className="social-search-field">
        <Search size={18} />
        <input
          aria-label="Hľadať člena klubu"
          placeholder="Nájdi člena podľa mena"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="club-member-list">
        {players.filter(matches).map(row)}
        {!players.length && <p className="practice-muted">Zatiaľ žiadni hráči.</p>}
        {players.length > 0 && !players.some(matches) && (
          <p className="practice-muted">Takého člena tu nemáme.</p>
        )}
      </div>

      {myRole && myRole !== "owner" && (
        <button type="button" className="btn-secondary club-leave" disabled={busy} onClick={leave}>
          <LogOut size={16} /> Opustiť klub
        </button>
      )}
    </section>
  );
}
