"use client";

import { useEffect, useRef, useState } from "react";

/** Records up to 29 s, sends it to Dictate and hands back the finished text. */
export default function DictateButton({
  token,
  language,
  onText,
  label,
}: {
  token: string;
  language: string;
  onText: (text: string) => void;
  label: string;
}) {
  const [state, setState] = useState<"idle" | "recording" | "writing">("idle");
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    };
  }, []);

  async function send(audio: Blob) {
    setState("writing");
    try {
      const form = new FormData();
      form.append("audio", audio, "note.webm");
      form.append("language", language);
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      onText(json.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dictation failed");
    } finally {
      setState("idle");
    }
  }

  async function toggle() {
    if (state === "recording") return recorderRef.current?.stop();
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        clearTimeout(limit);
        stream.getTracks().forEach((t) => t.stop());
        if (aliveRef.current) send(new Blob(chunks, { type: "audio/webm" }));
      };
      const limit = setTimeout(() => recorder.state === "recording" && recorder.stop(), 29000);
      recorderRef.current = recorder;
      recorder.start();
      setState("recording");
    } catch {
      setError("Microphone permission denied or unavailable.");
    }
  }

  return (
    <div>
      <button type="button" onClick={toggle} disabled={state === "writing"} className="vouch-btn-red vouch-pill">
        {state === "recording" ? "⏹ Stop" : state === "writing" ? "Writing…" : `🎙️ ${label}`}
      </button>
      {error && <div className="vouch-error">{error}</div>}
    </div>
  );
}
