"use client";

import { useState } from "react";
import DictateButton from "./DictateButton";

export default function DareProof({
  token,
  language,
  onDone,
}: {
  token: string;
  language: string;
  onDone: (dare: any) => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/proof", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      onDone(json.dare);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't check that");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ width: "100%", display: "grid", gap: 10 }}>
      <textarea
        className="vouch-input"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="What did you do? e.g. 50 squats in two sets of 25"
      />
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <DictateButton token={token} language={language} label="Say it" onText={setNote} />
        <button type="submit" disabled={busy} className="vouch-btn-red vouch-pill">
          {busy ? "Checking…" : "Submit proof ✓"}
        </button>
      </div>
      {error && <div className="vouch-error">{error}</div>}
    </form>
  );
}
