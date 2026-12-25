"use client";

import { useState, useRef } from "react";

type Mode = "routine" | "log";
type Sport = "gym" | "running" | "cycling" | "swimming";

interface RoutineDay {
  day: string;
  sport: Sport | null;
  session_name: string;
  minutes: number;
  is_rest_day: boolean;
}

interface ParsedLog {
  sport: Sport;
  duration_minutes: number;
  details: { summary: string; sets_or_distance?: string };
  confidence: number;
}

const SPORT_META: Record<
  Sport,
  { label: string; emoji: string; color: string; bg: string; border: string }
> = {
  gym: {
    label: "Gym",
    emoji: "🏋️",
    color: "#fb923c",
    bg: "rgba(251, 146, 60, 0.12)",
    border: "rgba(251, 146, 60, 0.35)",
  },
  running: {
    label: "Running",
    emoji: "🏃",
    color: "#38bdf8",
    bg: "rgba(56, 189, 248, 0.12)",
    border: "rgba(56, 189, 248, 0.35)",
  },
  cycling: {
    label: "Cycling",
    emoji: "🚴",
    color: "#a78bfa",
    bg: "rgba(167, 139, 250, 0.12)",
    border: "rgba(167, 139, 250, 0.35)",
  },
  swimming: {
    label: "Swimming",
    emoji: "🏊",
    color: "#2dd4bf",
    bg: "rgba(45, 212, 191, 0.12)",
    border: "rgba(45, 212, 191, 0.35)",
  },
};

export default function Home() {
  const [mode, setMode] = useState<Mode>("routine");
  const [text, setText] = useState("Gym three days, run twice, swim on Sunday");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [routine, setRoutine] = useState<RoutineDay[] | null>(null);
  const [pendingLog, setPendingLog] = useState<ParsedLog | null>(null);
  const [streak, setStreak] = useState(0);
  const [error, setError] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setTranscript("");
    setPendingLog(null);
    setText(
      next === "routine"
        ? "Gym three days, run twice, swim on Sunday"
        : "Aaj 45 minute gym, 3 sets bench press 60 kg"
    );
  }

  async function runPipeline(formData: FormData) {
    setLoading(true);
    setError("");
    setTranscript("");
    try {
      const res = await fetch("/api/voice", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong");

      setTranscript(data.transcript || "");
      if (mode === "routine") {
        setRoutine(data.parsed?.days || []);
      } else {
        setPendingLog(data.parsed || null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault();
    const formData = new FormData();
    formData.append("mode", mode);
    formData.append("text", text);
    await runPipeline(formData);
  }

  async function toggleRecording() {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(chunksRef.current, { type: "audio/webm" });
        stream.getTracks().forEach((t) => t.stop());

        const formData = new FormData();
        formData.append("mode", mode);
        formData.append("audio", audioBlob, "recording.webm");
        await runPipeline(formData);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError("Microphone permission denied or unavailable.");
    }
  }

  function confirmLog() {
    setStreak((s) => s + 1);
    setPendingLog(null);
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(ellipse at top, #1e293b 0%, #0b1120 55%, #060913 100%)",
        color: "#f8fafc",
        fontFamily:
          'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        padding: "2.5rem 1.25rem 5rem",
      }}
    >
      <main style={{ maxWidth: 680, margin: "0 auto" }}>
        {/* Header & Streak Card */}
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
            marginBottom: "2rem",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
              <span
                style={{
                  display: "inline-flex",
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: "linear-gradient(135deg, #22c55e, #0ea5e9)",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.15rem",
                  fontWeight: 800,
                  color: "#060913",
                  boxShadow: "0 0 20px rgba(34, 197, 94, 0.25)",
                }}
              >
                V
              </span>
              <h1
                style={{
                  fontSize: "2rem",
                  fontWeight: 800,
                  letterSpacing: "-0.03em",
                  margin: 0,
                }}
              >
                Vouch
              </h1>
            </div>
            <p
              style={{
                color: "#94a3b8",
                fontSize: "0.95rem",
                margin: "0.35rem 0 0",
              }}
            >
              Four sports, one streak. Built by speaking.
            </p>
          </div>

          <div
            style={{
              background:
                streak > 0
                  ? "linear-gradient(135deg, rgba(34,197,94,0.18), rgba(16,185,129,0.08))"
                  : "rgba(30, 41, 59, 0.65)",
              border: `1px solid ${
                streak > 0 ? "rgba(74, 222, 128, 0.45)" : "rgba(148, 163, 184, 0.18)"
              }`,
              boxShadow:
                streak > 0 ? "0 0 24px rgba(34, 197, 94, 0.2)" : "none",
              padding: "0.7rem 1.2rem",
              borderRadius: 16,
              textAlign: "center",
              minWidth: 96,
              backdropFilter: "blur(8px)",
            }}
          >
            <div
              style={{
                fontSize: "1.6rem",
                fontWeight: 800,
                color: streak > 0 ? "#4ade80" : "#e2e8f0",
                lineHeight: 1.1,
              }}
            >
              {streak > 0 ? `🔥 ${streak}` : streak}
            </div>
            <div
              style={{
                fontSize: "0.68rem",
                fontWeight: 600,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: streak > 0 ? "#86efac" : "#94a3b8",
                marginTop: 4,
              }}
            >
              Day Streak
            </div>
          </div>
        </header>

        {/* Segmented Mode Switcher */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "0.4rem",
            padding: "0.35rem",
            background: "rgba(15, 23, 42, 0.85)",
            border: "1px solid rgba(148, 163, 184, 0.15)",
            borderRadius: 14,
            marginBottom: "1.25rem",
          }}
        >
          {(["routine", "log"] as Mode[]).map((tab) => {
            const active = mode === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => switchMode(tab)}
                style={{
                  padding: "0.7rem 1rem",
                  borderRadius: 10,
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.95rem",
                  transition: "all 0.18s ease",
                  background: active
                    ? "linear-gradient(135deg, #0ea5e9, #38bdf8)"
                    : "transparent",
                  color: active ? "#06101f" : "#94a3b8",
                  boxShadow: active
                    ? "0 4px 14px rgba(56, 189, 248, 0.25)"
                    : "none",
                }}
              >
                {tab === "routine" ? "1. Build Routine" : "2. Log Workout"}
              </button>
            );
          })}
        </div>

        {/* Main Input Card */}
        <section
          style={{
            background: "rgba(15, 23, 42, 0.72)",
            border: "1px solid rgba(148, 163, 184, 0.16)",
            borderRadius: 20,
            padding: "1.35rem",
            backdropFilter: "blur(12px)",
            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
          }}
        >
          <form onSubmit={handleTextSubmit}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "0.65rem",
              }}
            >
              <label
                style={{
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  color: "#cbd5e1",
                }}
              >
                {mode === "routine"
                  ? "Speak or type your weekly goal"
                  : "Speak or type today's workout (English / Hinglish)"}
              </label>
              <span
                style={{
                  fontSize: "0.72rem",
                  color: "#64748b",
                  fontWeight: 500,
                }}
              >
                Saaras v4 · Sarvam 105B
              </span>
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder={
                mode === "routine"
                  ? "e.g. Gym three days, run twice, swim on Sunday"
                  : "e.g. Aaj 45 minute gym, 3 sets bench press 60 kg"
              }
              style={{
                width: "100%",
                padding: "0.9rem 1rem",
                borderRadius: 12,
                border: "1px solid rgba(148, 163, 184, 0.2)",
                background: "rgba(2, 6, 23, 0.65)",
                color: "#f8fafc",
                fontSize: "0.98rem",
                lineHeight: 1.5,
                boxSizing: "border-box",
                outline: "none",
                resize: "vertical",
              }}
            />

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "0.75rem",
                marginTop: "0.95rem",
              }}
            >
              <button
                type="button"
                onClick={toggleRecording}
                disabled={loading}
                style={{
                  flex: "1 1 180px",
                  padding: "0.8rem 1.25rem",
                  borderRadius: 12,
                  border: "none",
                  cursor: loading ? "not-allowed" : "pointer",
                  fontWeight: 700,
                  fontSize: "0.95rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.5rem",
                  background: recording
                    ? "linear-gradient(135deg, #ef4444, #dc2626)"
                    : "linear-gradient(135deg, #6366f1, #8b5cf6)",
                  color: "#fff",
                  boxShadow: recording
                    ? "0 0 22px rgba(239, 68, 68, 0.45)"
                    : "0 4px 16px rgba(99, 102, 241, 0.3)",
                  opacity: loading ? 0.6 : 1,
                  transition: "all 0.18s ease",
                }}
              >
                <span>{recording ? "⏹" : "🎙️"}</span>
                <span>{recording ? "Stop Recording" : "Speak (Voice Input)"}</span>
              </button>

              <button
                type="submit"
                disabled={loading || recording}
                style={{
                  flex: "1 1 160px",
                  padding: "0.8rem 1.4rem",
                  borderRadius: 12,
                  border: "none",
                  cursor: loading || recording ? "not-allowed" : "pointer",
                  fontWeight: 700,
                  fontSize: "0.95rem",
                  background: "linear-gradient(135deg, #22c55e, #16a34a)",
                  color: "#052e16",
                  boxShadow: "0 4px 16px rgba(34, 197, 94, 0.25)",
                  opacity: loading || recording ? 0.6 : 1,
                  transition: "all 0.18s ease",
                }}
              >
                {loading ? "Processing..." : "Run from Text →"}
              </button>
            </div>
          </form>

          {transcript && (
            <div
              style={{
                marginTop: "1rem",
                padding: "0.7rem 0.95rem",
                borderRadius: 10,
                background: "rgba(56, 189, 248, 0.08)",
                border: "1px solid rgba(56, 189, 248, 0.2)",
                fontSize: "0.88rem",
                color: "#bae6fd",
              }}
            >
              <strong style={{ color: "#38bdf8" }}>Heard:</strong>{" "}
              <em>&ldquo;{transcript}&rdquo;</em>
            </div>
          )}

          {error && (
            <div
              style={{
                marginTop: "1rem",
                padding: "0.85rem 1rem",
                borderRadius: 10,
                background: "rgba(127, 29, 29, 0.45)",
                border: "1px solid rgba(248, 113, 113, 0.35)",
                color: "#fecaca",
                fontSize: "0.9rem",
              }}
            >
              <strong>Error:</strong> {error}
            </div>
          )}
        </section>

        {/* 7-Day Routine Cards */}
        {mode === "routine" && routine && routine.length > 0 && (
          <section style={{ marginTop: "2rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                marginBottom: "0.85rem",
              }}
            >
              <h2
                style={{
                  fontSize: "1.2rem",
                  fontWeight: 700,
                  margin: 0,
                  color: "#f8fafc",
                }}
              >
                Your Weekly Routine
              </h2>
              <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                {routine.filter((d) => !d.is_rest_day).length} active days ·{" "}
                {routine.filter((d) => d.is_rest_day).length} rest
              </span>
            </div>

            <div style={{ display: "grid", gap: "0.65rem" }}>
              {routine.map((item) => {
                const meta = item.sport ? SPORT_META[item.sport] : null;
                return (
                  <div
                    key={item.day}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "1rem",
                      padding: "0.95rem 1.15rem",
                      background: item.is_rest_day
                        ? "rgba(15, 23, 42, 0.45)"
                        : "rgba(30, 41, 59, 0.65)",
                      border: `1px solid ${
                        item.is_rest_day
                          ? "rgba(148, 163, 184, 0.1)"
                          : "rgba(148, 163, 184, 0.2)"
                      }`,
                      borderRadius: 14,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.85rem",
                      }}
                    >
                      <span
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 10,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "1.15rem",
                          background: meta
                            ? meta.bg
                            : "rgba(148, 163, 184, 0.1)",
                          border: `1px solid ${
                            meta ? meta.border : "rgba(148, 163, 184, 0.2)"
                          }`,
                        }}
                      >
                        {meta ? meta.emoji : "💤"}
                      </span>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "0.98rem" }}>
                          {item.day}
                        </div>
                        <div style={{ color: "#94a3b8", fontSize: "0.86rem" }}>
                          {item.is_rest_day
                            ? "Recovery & Rest"
                            : item.session_name}
                        </div>
                      </div>
                    </div>

                    <span
                      style={{
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        padding: "0.3rem 0.7rem",
                        borderRadius: 999,
                        background: meta
                          ? meta.bg
                          : "rgba(148, 163, 184, 0.1)",
                        color: meta ? meta.color : "#94a3b8",
                        border: `1px solid ${
                          meta ? meta.border : "rgba(148, 163, 184, 0.2)"
                        }`,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.is_rest_day
                        ? "Protected"
                        : `${meta?.label ?? item.sport} · ${item.minutes}m`}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Log Confirm Card */}
        {mode === "log" && pendingLog && (
          <section
            style={{
              marginTop: "2rem",
              padding: "1.4rem",
              background:
                "linear-gradient(135deg, rgba(15, 23, 42, 0.9), rgba(30, 41, 59, 0.75))",
              border: "1px solid rgba(56, 189, 248, 0.4)",
              borderRadius: 18,
              boxShadow: "0 12px 32px rgba(14, 165, 233, 0.15)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "1rem",
              }}
            >
              <h2
                style={{
                  fontSize: "1.15rem",
                  fontWeight: 700,
                  margin: 0,
                  color: "#38bdf8",
                }}
              >
                Confirm Workout Log
              </h2>
              <span
                style={{
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  padding: "0.25rem 0.65rem",
                  borderRadius: 999,
                  background: SPORT_META[pendingLog.sport]?.bg,
                  color: SPORT_META[pendingLog.sport]?.color,
                  border: `1px solid ${SPORT_META[pendingLog.sport]?.border}`,
                }}
              >
                {SPORT_META[pendingLog.sport]?.emoji}{" "}
                {SPORT_META[pendingLog.sport]?.label ?? pendingLog.sport}
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "0.75rem",
                marginBottom: "1rem",
              }}
            >
              <div
                style={{
                  background: "rgba(2, 6, 23, 0.55)",
                  padding: "0.75rem 0.9rem",
                  borderRadius: 10,
                  border: "1px solid rgba(148, 163, 184, 0.12)",
                }}
              >
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                  Duration
                </div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>
                  {pendingLog.duration_minutes} mins
                </div>
              </div>
              <div
                style={{
                  background: "rgba(2, 6, 23, 0.55)",
                  padding: "0.75rem 0.9rem",
                  borderRadius: 10,
                  border: "1px solid rgba(148, 163, 184, 0.12)",
                }}
              >
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                  Confidence
                </div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>
                  {Math.round((pendingLog.confidence ?? 0.95) * 100)}%
                </div>
              </div>
            </div>

            <div
              style={{
                background: "rgba(2, 6, 23, 0.55)",
                padding: "0.85rem 1rem",
                borderRadius: 10,
                border: "1px solid rgba(148, 163, 184, 0.12)",
                marginBottom: "1.15rem",
                fontSize: "0.95rem",
                color: "#e2e8f0",
              }}
            >
              {pendingLog.details?.summary}
            </div>

            <button
              type="button"
              onClick={confirmLog}
              style={{
                width: "100%",
                padding: "0.85rem 1.4rem",
                borderRadius: 12,
                border: "none",
                cursor: "pointer",
                fontWeight: 700,
                fontSize: "0.98rem",
                background: "linear-gradient(135deg, #22c55e, #10b981)",
                color: "#052e16",
                boxShadow: "0 6px 20px rgba(34, 197, 94, 0.25)",
              }}
            >
              Confirm &amp; Keep Streak Alive (+1)
            </button>
          </section>
        )}
      </main>
    </div>
  );
}