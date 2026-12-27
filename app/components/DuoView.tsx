"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { PhotoSlots, PhotoViewer } from "./Photos";

type Buddy = { handle: string; name: string };

export default function DuoView({ token, me, buddies }: { token: string; me: string; buddies: Buddy[] }) {
  const [sessions, setSessions] = useState<any[]>([]);
  const [partner, setPartner] = useState("");
  const [sport, setSport] = useState("gym");
  const [minutes, setMinutes] = useState(45);
  const [photos, setPhotos] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(token, "/api/duo").then((r) => setSessions(r.sessions)).catch((e) => setStatus(e.message));
  }, [token]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);

  async function send(body: object, done: string) {
    setBusy(true);
    setStatus("");
    try {
      await api(token, "/api/duo", body);
      setStatus(done);
      setPhotos([]);
      load();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const confirmed = sessions.filter((s) => s.status === "confirmed").length;

  return (
    <div className="cols even">
      <section className="vouch-card vouch-box stack">
        <div>
          <h2 className="vouch-h2">Trained together?</h2>
          <p className="vouch-muted">Upload photos of you both. AI checks them, then your partner confirms.</p>
        </div>
        {buddies.length === 0 ? (
          <p className="vouch-muted">Add a buddy first, from Buddy &amp; Dares or Find Buddies.</p>
        ) : (
          <>
            <div className="wrap" style={{ flexWrap: "nowrap" }}>
              <select className="vouch-input" aria-label="Partner" value={partner} onChange={(e) => setPartner(e.target.value)}>
                <option value="">Choose partner</option>
                {buddies.map((b) => (
                  <option key={b.handle} value={b.handle}>{b.name}</option>
                ))}
              </select>
              <select className="vouch-input" aria-label="Sport" value={sport} onChange={(e) => setSport(e.target.value)}>
                <option value="gym">Gym</option>
                <option value="running">Running</option>
                <option value="cycling">Cycling</option>
                <option value="swimming">Swimming</option>
              </select>
              <input className="vouch-input" aria-label="Minutes" type="number" min={5} max={300} style={{ width: 90 }} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
            </div>
            <PhotoSlots photos={photos} onChange={setPhotos} />
            <button
              type="button"
              className="vouch-btn-red vouch-pill"
              disabled={busy || !partner || photos.filter(Boolean).length < 3}
              onClick={() => send({ partner, sport, minutes, photos }, "Sent. Waiting for your partner to confirm.")}
            >
              {busy ? "Checking…" : "Send duo proof"}
            </button>
          </>
        )}
        {status && <div className="vouch-muted">{status}</div>}
      </section>

      <section className="vouch-card vouch-box">
        <div className="row">
          <h2 className="vouch-h2">Our sessions</h2>
          <span className="tag on">{confirmed} confirmed</span>
        </div>
        {sessions.length === 0 && <p className="vouch-muted">No duo sessions yet.</p>}
        {sessions.map((s) => (
          <div key={s.id} className="item" style={{ display: "grid", gap: 8 }}>
            <div className="row">
              <div>
                <strong>{s.byName} + {s.partnerName}</strong>
                <div className="vouch-muted">{s.sport} · {s.minutes}m · {new Date(s.createdAt).toLocaleDateString()}</div>
              </div>
              <span className={`tag${s.status === "confirmed" ? " on" : ""}`}>{s.status}</span>
            </div>
            <PhotoViewer token={token} url={`/api/duo?id=${s.id}`} />
            {s.status === "pending" && s.partner === me && (
              <div className="wrap">
                <button type="button" className="vouch-btn-red vouch-pill" disabled={busy} onClick={() => send({ action: "confirm", id: s.id }, "Confirmed!")}>
                  Vouch, we did it
                </button>
                <button type="button" className="vouch-link" onClick={() => send({ action: "decline", id: s.id }, "Declined.")}>
                  That&apos;s not right
                </button>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
