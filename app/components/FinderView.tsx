"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

export default function FinderView({ token, buddies }: { token: string; buddies: { handle: string }[] }) {
  const [form, setForm] = useState({ city: "", sport: "gym", time: "morning", want: "duo", about: "", adult: false });
  const [listed, setListed] = useState(false);
  const [people, setPeople] = useState<any[]>([]);
  const [sent, setSent] = useState<string[]>([]);
  const [status, setStatus] = useState("");

  const load = useCallback(() => {
    api(token, "/api/finder")
      .then((r) => {
        setListed(Boolean(r.mine));
        if (r.mine) setForm((f) => ({ ...f, ...r.mine, adult: true }));
        setPeople(r.people);
      })
      .catch((e) => setStatus(e.message));
  }, [token]);
  useEffect(load, [load]);

  const run = (task: Promise<unknown>, after: () => void) => {
    setStatus("");
    task.then(after).catch((e) => setStatus(e.message));
  };
  const set = (key: string, value: unknown) => setForm((f) => ({ ...f, [key]: value }));
  const select = (key: "sport" | "time" | "want", options: string[], label: string) => (
    <select className="vouch-input" aria-label={label} value={form[key]} onChange={(e) => set(key, e.target.value)}>
      {options.map((o) => (
        <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>
      ))}
    </select>
  );

  return (
    <div className="cols">
      <section className="vouch-card vouch-box">
        <h2 className="vouch-h2">People looking for accountability</h2>
        {!listed && <p className="vouch-muted">Add your own card to see who&apos;s looking.</p>}
        {listed && people.length === 0 && <p className="vouch-muted">Nobody else yet. Invite a friend!</p>}
        {people.map((p) => {
          const isBuddy = buddies.some((b) => b.handle === p.handle);
          return (
            <div key={p.handle} className="item">
              <div>
                <strong>{p.name}</strong> <span className="vouch-muted">@{p.handle}</span>
                <div className="vouch-muted">{p.city} · {p.sport} · {p.time}s · wants a {p.want}</div>
                {p.about && <div dir="auto">{p.about}</div>}
              </div>
              <button
                type="button"
                className="vouch-btn-red vouch-pill"
                disabled={isBuddy || sent.includes(p.handle)}
                onClick={() => run(api(token, "/api/buddy", { action: "request", targetHandle: p.handle }), () => setSent((s) => [...s, p.handle]))}
              >
                {isBuddy ? "Buddies" : sent.includes(p.handle) ? "Requested" : "Connect"}
              </button>
            </div>
          );
        })}
      </section>

      <section className="vouch-card vouch-box">
        <h2 className="vouch-h2">Your card</h2>
        <form
          style={{ display: "grid", gap: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            run(api(token, "/api/finder", form), () => {
              load();
              setStatus("Your card is live.");
            });
          }}
        >
          <input className="vouch-input" aria-label="City" placeholder="City (no addresses)" required value={form.city} onChange={(e) => set("city", e.target.value)} />
          {select("sport", ["gym", "running", "cycling", "swimming"], "Sport")}
          {select("time", ["morning", "afternoon", "evening", "night"], "Time of day")}
          {select("want", ["duo", "group"], "Looking for")}
          <textarea className="vouch-input" aria-label="About you" placeholder="Your goal, in a line" maxLength={120} value={form.about} onChange={(e) => set("about", e.target.value)} />
          <label className="vouch-muted">
            <input type="checkbox" checked={form.adult} onChange={(e) => set("adult", e.target.checked)} /> I&apos;m 18 or older
          </label>
          <button type="submit" className="vouch-btn-red vouch-pill">{listed ? "Update card" : "Join the finder"}</button>
          {listed && (
            <button type="button" className="vouch-link" onClick={() => run(api(token, "/api/finder", { action: "leave" }), () => { setListed(false); setPeople([]); })}>
              Remove my card
            </button>
          )}
        </form>
        {status && <div className="vouch-muted" style={{ marginTop: 8 }}>{status}</div>}
        <p className="vouch-muted" style={{ marginTop: 12 }}>Meet in public places, and don&apos;t share your home address.</p>
      </section>
    </div>
  );
}
