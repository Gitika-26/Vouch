"use client";

import { useState } from "react";

type Mode = "routine" | "log";

export default function Home() {
  const [mode, setMode] = useState<Mode>("routine");
  const [text, setText] = useState("Gym three days, run twice, swim on Sunday");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string>("");
  const [error, setError] = useState<string>("");

  function switchMode(next: Mode) {
    setMode(next);
    setResult("");
    setError("");
    setText(
      next === "routine"
        ? "Gym three days, run twice, swim on Sunday"
        : "Aaj 45 minute gym, 3 sets bench press 60 kg"
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setResult("");

    try {
      const formData = new FormData();
      formData.append("mode", mode);
      formData.append("text", text);

      const res = await fetch("/api/voice", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Something went wrong");
      }

      setResult(JSON.stringify(data.parsed, null, 2));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ maxWidth: 680, margin: "0 auto" }}>
      <h1 style={{ fontSize: "2.5rem", marginBottom: "0.25rem" }}>Vouch</h1>
      <p style={{ color: "#94a3b8", fontSize: "1.05rem", marginTop: 0 }}>
        Build your week by speaking. Keep your streak alive with a buddy and a dare.
      </p>

      {/* Mode Switcher */}
      <div style={{ display: "flex", gap: "0.75rem", marginTop: "1.5rem" }}>
        <button
          type="button"
          onClick={() => switchMode("routine")}
          style={{
            padding: "0.6rem 1.2rem",
            borderRadius: "8px",
            border: "none",
            cursor: "pointer",
            fontWeight: 600,
            background: mode === "routine" ? "#38bdf8" : "#1e293b",
            color: mode === "routine" ? "#0f172a" : "#e2e8f0",
          }}
        >
          1. Build Routine
        </button>
        <button
          type="button"
          onClick={() => switchMode("log")}
          style={{
            padding: "0.6rem 1.2rem",
            borderRadius: "8px",
            border: "none",
            cursor: "pointer",
            fontWeight: 600,
            background: mode === "log" ? "#38bdf8" : "#1e293b",
            color: mode === "log" ? "#0f172a" : "#e2e8f0",
          }}
        >
          2. Log Workout
        </button>
      </div>

      {/* Input Form */}
      <form onSubmit={handleSubmit} style={{ marginTop: "1.25rem" }}>
        <label style={{ display: "block", marginBottom: "0.5rem", color: "#cbd5e1" }}>
          {mode === "routine"
            ? "Describe your weekly routine:"
            : "Log today's workout (English or Hinglish):"}
        </label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          style={{
            width: "100%",
            padding: "0.75rem",
            borderRadius: "8px",
            border: "1px solid #334155",
            background: "#1e293b",
            color: "#f8fafc",
            fontSize: "1rem",
            boxSizing: "border-box",
          }}
        />
        <button
          type="submit"
          disabled={loading}
          style={{
            marginTop: "0.75rem",
            padding: "0.7rem 1.5rem",
            borderRadius: "8px",
            border: "none",
            cursor: loading ? "not-allowed" : "pointer",
            fontWeight: 600,
            background: "#22c55e",
            color: "#052e16",
            fontSize: "1rem",
          }}
        >
          {loading ? "Calling Sarvam..." : "Run Sarvam Pipeline"}
        </button>
      </form>

      {/* Error Box */}
      {error && (
        <div
          style={{
            marginTop: "1.25rem",
            padding: "1rem",
            borderRadius: "8px",
            background: "#450a0a",
            color: "#fca5a5",
          }}
        >
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* Result Box */}
      {result && (
        <div
          style={{
            marginTop: "1.25rem",
            padding: "1rem",
            borderRadius: "8px",
            background: "#1e293b",
            overflowX: "auto",
          }}
        >
          <strong style={{ display: "block", marginBottom: "0.5rem", color: "#38bdf8" }}>
            Parsed JSON from Sarvam:
          </strong>
          <pre style={{ margin: 0, fontSize: "0.9rem", color: "#e2e8f0" }}>
            {result}
          </pre>
        </div>
      )}
    </main>
  );
}