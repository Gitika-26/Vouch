"use client";

import { useState } from "react";

/** Photo or PDF of a trainer's chart -> Document AI -> weekly routine. */
export default function ScanCard({
  token,
  language,
  onRoutine,
}: {
  token: string;
  language: string;
  onRoutine: (days: any[]) => void;
}) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const headers = { Authorization: `Bearer ${token}` };

  async function upload(file: File) {
    setBusy(true);
    setStatus("Uploading…");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("language", language);
      let res = await fetch("/api/scan", { method: "POST", headers, body: form });
      let json = await res.json();
      if (!res.ok) throw new Error(json.error);

      setStatus("Sarvam Vision is reading your chart…");
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        res = await fetch(`/api/scan?jobId=${encodeURIComponent(json.jobId)}`, { headers });
        const poll = await res.json();
        if (!res.ok) throw new Error(poll.error);
        if (poll.done) {
          onRoutine(poll.days);
          setStatus("Routine added. Edit any day below.");
          return;
        }
      }
      throw new Error("This is taking too long. Try again.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="vouch-card vouch-box">
      <h2 className="vouch-h2">📷 Scan your workout chart</h2>
      <p className="vouch-muted">Upload a photo or PDF (under 4 MB). It replaces this week&apos;s routine.</p>
      <input
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
          e.target.value = "";
        }}
      />
      {status && <div className="vouch-muted" style={{ marginTop: 10 }}>{status}</div>}
    </section>
  );
}
