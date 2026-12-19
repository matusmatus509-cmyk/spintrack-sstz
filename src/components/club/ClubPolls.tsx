import { BarChart3, Check, Lock, Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { supabase } from "../../lib/supabase";
import type { ClubMember, ClubPoll } from "../../types/community";
import {
  ATTENDANCE_OPTIONS,
  formatDeadline,
  myVote,
  parsePollOptions,
  pollResults,
  pollStatus,
} from "../../utils/clubHub";
import { communityError } from "../../views/CommunityView";

interface PollProps {
  poll: ClubPoll;
  roster: ClubMember[];
  userId: string;
  canManage: boolean; // coach or owner
  onChanged: () => void;
  compact?: boolean;
}

export function PollCard({
  poll,
  roster,
  userId,
  canManage,
  onChanged,
  compact = false,
}: PollProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string[] | null>(null);
  const { results, voters } = pollResults(poll);
  const status = pollStatus(poll);
  const mine = picked ?? myVote(poll, userId);
  const isAuthor = poll.author_id === userId;
  const nameOf = (id: string) =>
    roster.find((m) => m.user_id === id)?.profile.display_name || "Bývalý člen";
  const pollUnanswered = results.every((r) => r.count === 0);
  const notVoted = roster.filter(
    (m) => !poll.votes.some((vote) => vote.voter_id === m.user_id),
  );

  const call = async (fn: string, args: Record<string, unknown>) => {
    if (!supabase) return;
    setBusy(true);
    setError("");
    try {
      const result = await supabase.rpc(fn, args);
      if (result.error) throw new Error(result.error.message);
      setPicked(null);
      onChanged();
    } catch (e) {
      setError(communityError(e));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (optionId: string) => {
    if (status.closed || busy) return;
    if (poll.multiple) {
      setPicked((prev) => {
        const base = prev ?? myVote(poll, userId);
        return base.includes(optionId)
          ? base.filter((id) => id !== optionId)
          : [...base, optionId];
      });
      return;
    }
    // Single choice: tapping the current answer retracts it, otherwise it votes at once.
    const current = myVote(poll, userId);
    const next = current.includes(optionId) ? [] : [optionId];
    void call("vote_club_poll", { p_poll: poll.id, p_options: next });
  };

  const dirty =
    picked !== null &&
    (picked.length !== myVote(poll, userId).length ||
      picked.some((id) => !myVote(poll, userId).includes(id)));

  return (
    <article
      className={`club-poll${compact ? " is-compact" : ""}${status.closed ? " is-closed" : ""}`}
      aria-label={`Anketa: ${poll.question}`}
    >
      <header className="club-poll-head">
        <span className="club-poll-icon">
          <BarChart3 size={16} />
        </span>
        <div>
          <h4>{poll.question}</h4>
          <small>
            {status.label}
            {poll.multiple ? " · viac odpovedí" : " · jedna odpoveď"} ·{" "}
            <Users size={12} aria-hidden /> {voters}{" "}
            {voters === 1 ? "hlas" : "hlasov"}
          </small>
        </div>
        {status.closed && (
          <span className="club-poll-closed">
            <Lock size={12} /> Uzavretá
          </span>
        )}
      </header>

      <ul className="club-poll-options" aria-label="Možnosti">
        {results.map((result) => {
          const selected = mine.includes(result.optionId);
          return (
            <li key={result.optionId}>
              <button
                type="button"
                className={`club-poll-option${selected ? " is-selected" : ""}`}
                aria-pressed={selected}
                disabled={status.closed || busy}
                onClick={() => toggle(result.optionId)}
              >
                <span className="club-poll-check" aria-hidden>
                  {selected && <Check size={13} />}
                </span>
                <span className="club-poll-label">{result.label}</span>
                <span className="club-poll-count">
                  {result.count}
                  {voters > 0 && (
                    <small> · {Math.round(result.share * 100)} %</small>
                  )}
                </span>
                <span className="club-poll-bar" aria-hidden>
                  <span style={{ width: `${Math.round(result.share * 100)}%` }} />
                </span>
              </button>
              {!compact && result.voterIds.length > 0 && (
                <small className="club-poll-voters">
                  {result.voterIds.map((id) => nameOf(id)).join(", ")}
                </small>
              )}
            </li>
          );
        })}
      </ul>

      {poll.multiple && !status.closed && dirty && (
        <button
          type="button"
          className="btn-primary club-poll-save"
          disabled={busy}
          onClick={() =>
            void call("vote_club_poll", { p_poll: poll.id, p_options: picked })
          }
        >
          Uložiť moje odpovede
        </button>
      )}

      {!compact && !pollUnanswered && notVoted.length > 0 && !status.closed && (
        <small className="club-poll-pending">
          Bez odpovede: {notVoted.map((m) => m.profile.display_name).join(", ")}
        </small>
      )}

      {error && (
        <p role="alert" className="community-error">
          {error}
        </p>
      )}

      {(isAuthor || canManage) && (
        <div className="club-poll-actions">
          {!status.closed && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Uzavrieť anketu? Hlasovať sa už nedá."))
                  void call("manage_club_poll", { p_poll: poll.id, p_action: "close" });
              }}
            >
              <Lock size={14} /> Uzavrieť
            </button>
          )}
          <button
            type="button"
            className="text-button club-poll-delete"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Odstrániť anketu aj s hlasmi?"))
                void call("manage_club_poll", { p_poll: poll.id, p_action: "delete" });
            }}
          >
            <Trash2 size={14} /> Odstrániť
          </button>
        </div>
      )}
    </article>
  );
}

export function ClubPolls({
  clubId,
  polls,
  roster,
  userId,
  canManage,
  onChanged,
}: {
  clubId: string;
  polls: ClubPoll[];
  roster: ClubMember[];
  userId: string;
  canManage: boolean;
  onChanged: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState("");
  const [multiple, setMultiple] = useState(false);
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<"open" | "closed">("open");

  const open = polls.filter((poll) => !pollStatus(poll).closed);
  const closed = polls.filter((poll) => pollStatus(poll).closed);
  const visible = filter === "open" ? open : closed;

  const create = async () => {
    if (!supabase) return;
    const labels = parsePollOptions(options);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await supabase.rpc("create_club_poll", {
        p_club: clubId,
        p_question: question.trim(),
        p_options: labels,
        p_multiple: multiple,
        p_closes_at: deadline ? new Date(deadline).toISOString() : null,
        p_activity: null,
      });
      if (result.error) throw new Error(result.error.message);
      setQuestion("");
      setOptions("");
      setMultiple(false);
      setDeadline("");
      setNotice("Anketa je zverejnená pre celý klub.");
      onChanged();
    } catch (e) {
      setError(communityError(e));
    } finally {
      setBusy(false);
    }
  };

  const labels = parsePollOptions(options);
  const canCreate =
    question.trim().length > 0 && labels.length >= 2 && labels.length <= 12;

  return (
    <section className="club-polls" aria-label="Ankety klubu">
      <details className="glass-panel club-create-card">
        <summary>
          <span className="club-section-icon">
            <Plus size={18} />
          </span>
          <span>
            Nová anketa
            <small>Napríklad: Kto ide v utorok? Ktorý termín vyhovuje?</small>
          </span>
        </summary>
        <form
          className="community-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (canCreate) void create();
          }}
        >
          <label>
            Otázka
            <input
              required
              maxLength={200}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Kto ide v utorok na tréning?"
            />
          </label>
          <label>
            Možnosti (jedna na riadok)
            <textarea
              required
              rows={4}
              value={options}
              onChange={(event) => setOptions(event.target.value)}
              placeholder={ATTENDANCE_OPTIONS.join("\n")}
            />
            <small>
              {labels.length} {labels.length === 1 ? "možnosť" : "možností"} · 2 až 12
            </small>
          </label>
          <div className="club-poll-options-row">
            <label className="club-check">
              <input
                type="checkbox"
                checked={multiple}
                onChange={(event) => setMultiple(event.target.checked)}
              />
              Možno vybrať viac odpovedí
            </label>
            <label>
              Uzávierka (voliteľné)
              <input
                type="datetime-local"
                value={deadline}
                min={new Date(Date.now() + 60000).toISOString().slice(0, 16)}
                onChange={(event) => setDeadline(event.target.value)}
              />
            </label>
          </div>
          <button className="btn-primary" disabled={busy || !canCreate}>
            Zverejniť anketu
          </button>
        </form>
      </details>

      {error && (
        <p role="alert" className="community-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="community-message">
          {notice}
        </p>
      )}

      <div className="social-segments club-poll-filter" role="group" aria-label="Filter ankiet">
        <button aria-pressed={filter === "open"} onClick={() => setFilter("open")}>
          Otvorené ({open.length})
        </button>
        <button aria-pressed={filter === "closed"} onClick={() => setFilter("closed")}>
          Uzavreté ({closed.length})
        </button>
      </div>

      {!visible.length && (
        <section className="glass-panel community-empty club-empty">
          <span className="social-empty-icon">
            <BarChart3 size={26} />
          </span>
          <h3>{filter === "open" ? "Žiadne otvorené ankety" : "Žiadne uzavreté ankety"}</h3>
          <p>
            Vytvor anketu a zisti, kto ide na tréning, kedy sa hrá alebo kam
            na turnaj.
          </p>
        </section>
      )}

      {visible.map((poll) => (
        <PollCard
          key={poll.id}
          poll={poll}
          roster={roster}
          userId={userId}
          canManage={canManage}
          onChanged={onChanged}
        />
      ))}
      {polls.some((p) => p.closes_at && !pollStatus(p).closed) && (
        <small className="practice-muted">
          Uzávierka:{" "}
          {formatDeadline(
            polls
              .filter((p) => p.closes_at && !pollStatus(p).closed)
              .sort((a, b) => (a.closes_at! < b.closes_at! ? -1 : 1))[0].closes_at!,
          )}
        </small>
      )}
    </section>
  );
}
