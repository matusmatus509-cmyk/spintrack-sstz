import { Send, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { tournamentClubPayload } from "../utils/clubHub";

interface SharableTournament {
  id: string;
  title: string;
  date: string;
  url: string;
  registrationUrl: string;
  categories: { label: string }[];
}

// Lets any club member post a tournament to the club schedule. Renders nothing when
// the user is signed out or belongs to no club, so the list stays uncluttered.
export function ShareTournamentToClub({ event }: { event: SharableTournament }) {
  const [clubs, setClubs] = useState<{ id: string; name: string }[]>([]);
  const [clubId, setClubId] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let active = true;
    if (!supabase) return;
    void (async () => {
      const session = await supabase!.auth.getSession();
      if (!session.data.session) return;
      const result = await supabase!.from("clubs").select("id,name").order("name");
      if (!active || result.error) return;
      const list = (result.data || []) as { id: string; name: string }[];
      setClubs(list);
      setClubId((current) => current || list[0]?.id || "");
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!clubs.length) return null;

  const send = async () => {
    if (!supabase || !clubId || busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const result = await supabase.rpc("publish_club_activity", {
        p_club: clubId,
        p_local_id: crypto.randomUUID(),
        p_payload: tournamentClubPayload(event),
        p_scheduled: true,
        p_tags: [],
      });
      if (result.error) throw new Error(result.error.message);
      const name = clubs.find((c) => c.id === clubId)?.name || "klubu";
      setSent(true);
      setStatus({ tone: "ok", text: `Turnaj je v rozpise klubu ${name}.` });
    } catch {
      setStatus({
        tone: "error",
        text: "Turnaj sa do klubu nepodarilo poslať. Skús to znova.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="recommended-club-share">
      {clubs.length > 1 && (
        <label>
          <span className="sr-only">Klub</span>
          <select
            value={clubId}
            disabled={busy}
            onChange={(e) => {
              setClubId(e.target.value);
              setSent(false);
            }}
          >
            {clubs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="button" disabled={busy || !clubId || sent} onClick={() => void send()}>
        {sent ? <Check size={16} /> : <Send size={16} />}{" "}
        {sent ? "Poslané do klubu" : "Pošli do klubu"}
      </button>
      {status && (
        <small role={status.tone === "error" ? "alert" : "status"}>{status.text}</small>
      )}
    </div>
  );
}
