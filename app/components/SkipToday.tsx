"use client";

import { useEffect, useRef, useState } from "react";
import { findLanguage } from "@/lib/languages";
import { api } from "./api";

type Why = { text: string; audio: string } | null;
type Coach = { org_id: string; workspace_id: string; app_id: string } | null;

const MAX_SECONDS = 14;
const CALL_LIMIT_MS = 3 * 60 * 1000;

/** Voice cloning wants WAV, so turn the browser's recording into 16 kHz mono WAV. */
async function toWav(recording: Blob): Promise<Blob> {
  const context = new AudioContext();
  const decoded = await context.decodeAudioData(await recording.arrayBuffer());
  await context.close();
  const rate = 16000;
  const offline = new OfflineAudioContext(1, Math.ceil(Math.min(decoded.duration, MAX_SECONDS) * rate), rate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);

  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view], { type: "audio/wav" });
}

export default function SkipToday({
  token,
  handle,
  name,
  language,
  days,
  task,
  done,
  onDidTen,
}: {
  token: string;
  handle: string;
  name: string;
  language: string;
  days: number;
  task: string;
  done: boolean;
  onDidTen: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState<Why>(null);
  const [coach, setCoach] = useState<Coach>(null);
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [pep, setPep] = useState<{ text: string; audio: string; cloned: boolean; written: boolean } | null>(null);
  const [call, setCall] = useState<"off" | "connecting" | "on">("off");
  const [lines, setLines] = useState<{ role: string; content: string; draft?: boolean }[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const agentRef = useRef<{ stop: () => Promise<void> } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aliveRef = useRef(true);

  function hangUp() {
    if (timerRef.current) clearTimeout(timerRef.current);
    const agent = agentRef.current;
    agentRef.current = null;
    agent?.stop().catch(() => {});
    if (aliveRef.current) setCall("off");
  }

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      hangUp(); // never leave a call running (it is billed per minute)
    };
  }, []);

  async function post(fields: Record<string, string | Blob>) {
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.append(k, v));
    const res = await fetch("/api/skip", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Something went wrong");
    return json;
  }

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy("");
    }
  }

  // The coach's words as they are generated, ahead of the finished transcript.
  function draftLine(text: string) {
    if (!aliveRef.current || !text) return;
    setLines((all) => {
      const last = all[all.length - 1];
      if (last?.draft) return [...all.slice(0, -1), { ...last, content: last.content + text }];
      if (last?.role === "bot" && last.content.includes(text.trim())) return all;
      return [...all.slice(-5), { role: "bot", content: text, draft: true }];
    });
  }

  function finalLine(role: string, content: string) {
    if (!aliveRef.current) return;
    setLines((all) => {
      // The finished transcript replaces the draft of the same reply.
      const kept = role === "bot" ? all.filter((l) => !l.draft) : all;
      return [...kept.slice(-5), { role, content }];
    });
  }

  function show() {
    setOpen(true);
    // Fetch the call library now, so "Talk it out" starts sooner.
    import("@sarvam/voice-agents-sdk/browser").catch(() => {});
    run("Loading…", async () => {
      const json = await api(token, "/api/skip");
      setWhy(json.why);
      setCoach(json.coach);
    });
  }

  async function record() {
    if (recording) return recorderRef.current?.stop();
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        clearTimeout(limit);
        stream.getTracks().forEach((t) => t.stop());
        if (!aliveRef.current) return;
        setRecording(false);
        run("Saving your reason…", async () => {
          const wav = await toWav(new Blob(chunks, { type: recorder.mimeType }));
          setWhy((await post({ action: "save", consent: "yes", audio: wav })).why);
        });
      };
      const limit = setTimeout(() => recorder.state === "recording" && recorder.stop(), MAX_SECONDS * 1000);
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError("Microphone permission denied or unavailable.");
    }
  }

  const hear = () =>
    run("Making it in your voice…", async () => {
      setPep(await post({ action: "hear", language, days: String(days), task }));
    });

  const forget = () =>
    run("Deleting…", async () => {
      await post({ action: "delete" });
      setWhy(null);
      setPep(null);
    });

  async function talk() {
    if (!coach) return;
    setError("");
    setLines([]);
    setCall("connecting");
    try {
      const { ConversationAgent, BrowserAudioInterface, InteractionType } = await import(
        "@sarvam/voice-agents-sdk/browser"
      );
      const spoken = findLanguage(language)?.label;
      // The call is live only once Sarvam acknowledges it and the agent starts listening.
      let connected: (ok: boolean) => void = () => {};
      const ready = new Promise<boolean>((resolve) => (connected = resolve));
      const wait = setTimeout(() => connected(false), 12000);
      const failed = () => {
        connected(false);
        if (agentRef.current === agent) hangUp();
      };
      const agent = new ConversationAgent({
        apiKey: "",
        baseUrl: `${window.location.origin}/api/coach/`,
        customHeaders: { Authorization: `Bearer ${token}` },
        config: {
          ...coach,
          user_identifier: handle,
          user_identifier_type: "custom",
          interaction_type: InteractionType.CALL,
          input_sample_rate: 16000,
          output_sample_rate: 16000,
          agent_variables: { user_name: name, reason: why?.text || "", streak_days: String(days), today_task: task },
          ...(findLanguage(language)?.voice && spoken ? { initial_language_name: spoken as any } : {}),
        },
        audioInterface: new BrowserAudioInterface(),
        textCallback: async (msg: any) => draftLine(msg.text),
        eventCallback: async (event: any) => {
          if (event.type === "server.media.text_chunk") draftLine(event.text);
        },
        transcriptCallback: async (msg: any) => finalLine(String(msg.role).toLowerCase(), msg.content),
        stateCallback: async (state: any) => {
          if (state === "listening" || state === "speaking") connected(true);
          if (state === "error") failed();
        },
        endCallback: async () => failed(),
      });
      agentRef.current = agent;
      await agent.start();
      const ok = await ready;
      clearTimeout(wait);
      // The person may have hung up or left while we were connecting.
      if (!aliveRef.current || agentRef.current !== agent) {
        agent.stop().catch(() => {});
        if (aliveRef.current && !ok) setError("The coach couldn't connect. Please try again.");
        return;
      }
      if (!ok) throw new Error("Couldn't connect to the coach.");
      setCall("on");
      timerRef.current = setTimeout(hangUp, CALL_LIMIT_MS);
    } catch (err) {
      console.error(err);
      hangUp();
      if (aliveRef.current) setError("The coach couldn't connect. Check your microphone and try again.");
    }
  }

  function close() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    hangUp();
    setOpen(false);
    setPep(null);
    setError("");
  }

  if (!open)
    return (
      <button type="button" className="vouch-pill" onClick={show}>
        I don&apos;t feel like it today
      </button>
    );

  return (
    <section className="vouch-card vouch-box">
      <div className="row">
        <h2 className="vouch-h2">Before you skip</h2>
        <button type="button" className="vouch-link" onClick={close}>Close</button>
      </div>

      {!why && !busy && (
        <>
          <p>Say why you started, in any language. About 10 seconds. Another day, this is what brings you back.</p>
          <label className="vouch-muted" style={{ display: "block", marginBottom: 10 }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> This is my own
            voice. Sarvam may clone it to play messages back to me.
          </label>
          <button type="button" className="vouch-btn-red vouch-pill" disabled={!consent} onClick={record}>
            {recording ? "Stop" : "Record my reason"}
          </button>
        </>
      )}

      {why && (
        <>
          <p className="vouch-muted">You said: &ldquo;{why.text}&rdquo;</p>
          <div className="wrap">
            <button type="button" className="vouch-btn-red vouch-pill" disabled={!!busy || call !== "off"} onClick={hear}>
              1. Hear myself
            </button>
            {coach && (
              <button type="button" className="vouch-pill" disabled={!!busy} onClick={call === "off" ? talk : hangUp}>
                {call === "off" ? "2. Talk it out" : call === "connecting" ? "Connecting… (cancel)" : "Hang up"}
              </button>
            )}
          </div>

          {pep && (
            <div style={{ marginTop: 12 }}>
              <p>{pep.text}</p>
              <audio controls autoPlay src={`data:audio/wav;base64,${pep.audio}`} style={{ width: "100%" }} />
              <div className="vouch-muted">
                {pep.cloned ? "Your cloned voice (Sarvam)." : "Voice cloning didn't work, so this is your own recording."}
                {!pep.written && " The coach message couldn't be written, so these are your own words."}
              </div>
            </div>
          )}

          {lines.map((line, i) => (
            <div key={i} className="item">
              <div>
                <strong>{line.role.toLowerCase() === "user" ? "You" : "Coach"}</strong>
                <div className="vouch-muted">{line.content}</div>
              </div>
            </div>
          ))}

          <p style={{ marginTop: 14 }}>
            <strong>Just 10 minutes?</strong>
          </p>
          <div className="wrap">
            <button
              type="button"
              className="vouch-btn-red vouch-pill"
              disabled={done}
              onClick={() => {
                onDidTen();
                close();
              }}
            >
              {done ? "Already logged today" : "I did 10 minutes"}
            </button>
            <button type="button" className="vouch-link" disabled={!!busy} onClick={forget}>
              Delete my recording
            </button>
          </div>
        </>
      )}

      {busy && <div className="vouch-muted">{busy}</div>}
      {error && <div className="vouch-error">{error}</div>}
    </section>
  );
}
