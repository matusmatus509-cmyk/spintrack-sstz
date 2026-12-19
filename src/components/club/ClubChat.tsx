import { Send, Trash2, RefreshCw, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { ClubMessage } from "../../types/community";
import { communityError } from "../../views/CommunityView";
import { PlayerAvatar } from "../PlayerAvatar";

const LIMIT = 120;
const REFRESH_MS = 15000;

const timeLabel = (iso: string) => {
  const date = new Date(iso);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? date.toLocaleTimeString("sk-SK", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("sk-SK", { day: "numeric", month: "short" }) +
        " " +
        date.toLocaleTimeString("sk-SK", { hour: "2-digit", minute: "2-digit" });
};

export function ClubChat({
  clubId,
  userId,
  isOwner,
}: {
  clubId: string;
  userId: string;
  isOwner: boolean;
}) {
  const [messages, setMessages] = useState<ClubMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [revision, setRevision] = useState(0);
  const logRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const load = async () => {
      if (!supabase) return;
      const result = await supabase
        .from("club_messages")
        .select("*,author:profiles!author_id(id,display_name,handle,club)")
        .eq("club_id", clubId)
        .order("created_at", { ascending: false })
        .limit(LIMIT);
      if (!active) return;
      if (result.error) setError(communityError(result.error));
      else {
        setError("");
        setMessages(((result.data || []) as unknown as ClubMessage[]).reverse());
        setUpdatedAt(new Date());
      }
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, [clubId, revision]);

  useEffect(() => {
    const tick = () => {
      if (!document.hidden) setRevision((n) => n + 1);
    };
    const timer = setInterval(tick, REFRESH_MS);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);

  useEffect(() => {
    const log = logRef.current;
    if (log && stickToBottom.current) log.scrollTop = log.scrollHeight;
  }, [messages.length]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending || !supabase) return;
    setSending(true);
    setError("");
    try {
      const result = await supabase.rpc("post_club_message", {
        p_club: clubId,
        p_body: body,
      });
      if (result.error) throw new Error(result.error.message);
      setDraft("");
      stickToBottom.current = true;
      setRevision((n) => n + 1);
    } catch (e) {
      setError(communityError(e));
    } finally {
      setSending(false);
    }
  };

  const remove = async (message: ClubMessage) => {
    if (!supabase) return;
    if (!window.confirm("Odstrániť správu z chatu klubu?")) return;
    try {
      const result = await supabase.rpc("delete_club_message", {
        p_message: message.id,
      });
      if (result.error) throw new Error(result.error.message);
      setRevision((n) => n + 1);
    } catch (e) {
      setError(communityError(e));
    }
  };

  return (
    <section className="club-chat glass-panel" aria-label="Chat klubu">
      <header className="club-chat-head">
        <span className="club-section-icon">
          <MessageCircle size={18} />
        </span>
        <div>
          <h3>Chat klubu</h3>
          <small>
            {loading
              ? "Načítavam správy…"
              : updatedAt
                ? `Aktualizované ${updatedAt.toLocaleTimeString("sk-SK", { hour: "2-digit", minute: "2-digit" })} · obnovuje sa každých 15 s`
                : "Správy vidia iba členovia klubu."}
          </small>
        </div>
        <button
          type="button"
          className="social-icon-button"
          aria-label="Obnoviť chat"
          disabled={loading}
          onClick={() => setRevision((n) => n + 1)}
        >
          <RefreshCw size={17} />
        </button>
      </header>

      {error && (
        <p role="alert" className="community-error">
          {error}
        </p>
      )}

      <div
        className="club-chat-log"
        ref={logRef}
        role="log"
        aria-live="polite"
        onScroll={(event) => {
          const el = event.currentTarget;
          stickToBottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {!loading && !messages.length && (
          <div className="club-chat-empty">
            <MessageCircle size={26} />
            <strong>Zatiaľ žiadne správy</strong>
            <p>Napíš partii, kedy sa hrá, alebo polož otázku trénerovi.</p>
          </div>
        )}
        {messages.map((message) => {
          const mine = message.author_id === userId;
          const canDelete = mine || isOwner;
          return (
            <div
              key={message.id}
              className={`club-chat-message${mine ? " is-mine" : ""}`}
            >
              {!mine && (
                <PlayerAvatar name={message.author?.display_name || "?"} />
              )}
              <div className="club-chat-bubble">
                <div className="club-chat-meta">
                  <strong>{mine ? "Ty" : message.author?.display_name || "Člen"}</strong>
                  <time dateTime={message.created_at}>
                    {timeLabel(message.created_at)}
                  </time>
                </div>
                <p>{message.body}</p>
                {canDelete && (
                  <button
                    type="button"
                    className="club-chat-delete"
                    aria-label="Odstrániť správu"
                    onClick={() => void remove(message)}
                  >
                    <Trash2 size={13} />
                    {mine ? "Odstrániť" : "Odstrániť (zakladateľ)"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <form
        className="club-chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label>
          <span className="sr-only">Správa pre klub</span>
          <textarea
            rows={2}
            maxLength={2000}
            placeholder="Napíš správu partii…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
          />
        </label>
        <button
          type="submit"
          className="btn-primary"
          disabled={sending || !draft.trim()}
        >
          <Send size={16} />
          {sending ? "Odosielam…" : "Odoslať"}
        </button>
      </form>
    </section>
  );
}
