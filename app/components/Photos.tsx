"use client";

import { useState } from "react";
import { api } from "./api";

const SLOTS = ["Before", "Break", "After"];

// Shrink in the browser so three photos stay small enough to upload.
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7);
}

export function PhotoSlots({ photos, onChange }: { photos: string[]; onChange: (p: string[]) => void }) {
  return (
    <div className="slots">
      {SLOTS.map((label, i) => (
        <label key={label} className="slot">
          {photos[i] ? <img src={photos[i]} alt={label} /> : <span>＋</span>}
          <small>{label}</small>
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const next = [...photos];
              try {
                next[i] = await shrink(file);
                onChange(next);
              } catch {
                alert("That image format isn't supported. Use a JPG or PNG.");
              }
            }}
          />
        </label>
      ))}
    </div>
  );
}

export function PhotoViewer({ token, url }: { token: string; url: string }) {
  const [photos, setPhotos] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  if (photos) {
    return (
      <div className="slots">
        {photos.map((p, i) => (
          <div key={i} className="slot">
            <img src={p} alt={SLOTS[i]} />
            <small>{SLOTS[i]}</small>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        className="vouch-link"
        onClick={() => api(token, url).then((r) => setPhotos(r.photos)).catch((e) => setError(e.message))}
      >
        View photos
      </button>
      {error && <span className="vouch-error"> {error}</span>}
    </div>
  );
}

/** Photo proof for one of my own workouts. */
export function ProofPanel({
  token,
  logId,
  proof,
  vouched,
  onProof,
}: {
  token: string;
  logId: string;
  proof?: { status: string; reason: string };
  vouched: boolean;
  onProof: (p: { status: string; reason: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (proof?.status === "passed") {
    return (
      <div className="proof">
        <span className="vouch-muted">✅ AI check passed{vouched ? "" : " · waiting for a buddy to vouch"}</span>
        <PhotoViewer token={token} url={`/api/photos?logId=${logId}`} />
      </div>
    );
  }
  if (vouched) return null;

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const { proof } = await api(token, "/api/photos", { logId, photos });
      onProof(proof);
      setPhotos([]);
      if (proof.status === "passed") setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="proof">
      {proof?.status === "rejected" && <div className="vouch-error">✕ Rejected: {proof.reason} Upload again.</div>}
      {!open ? (
        <button type="button" className="vouch-link" onClick={() => setOpen(true)}>
          📸 Add photo proof
        </button>
      ) : (
        <>
          <PhotoSlots photos={photos} onChange={setPhotos} />
          <button
            type="button"
            className="vouch-btn-red vouch-pill"
            disabled={busy || photos.filter(Boolean).length < 3}
            onClick={submit}
          >
            {busy ? "AI is checking…" : "Check my photos"}
          </button>
          {error && <div className="vouch-error">{error}</div>}
        </>
      )}
    </div>
  );
}
