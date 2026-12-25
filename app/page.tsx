"use client";

import { useState, useRef, useEffect, useMemo } from "react";

type Mode = "routine" | "log";
type View = "overview" | "routine" | "log" | "sports" | "buddy";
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

interface LoggedWorkout extends ParsedLog {
  id: string;
  dayName: string;
  weekId: string;
  timestamp: string;
  vouched: boolean;
}

interface Dare {
  id: string;
  title: string;
  description: string;
  fromBuddy: string;
  status: "active" | "completed";
}

interface WeekMeta {
  id: string;
  label: string;
}

interface UserProfile {
  name: string;
  handle: string;
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SPORTS: Sport[] = ["gym", "running", "cycling", "swimming"];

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

const DARE_POOL = [
  { title: "50 Pushups Today", description: "Complete 50 pushups (any sets) to keep your streak alive." },
  { title: "20-Min Brisk Walk", description: "Get outside for 20 minutes—no phone scrolling allowed." },
  { title: "2-Minute Plank", description: "Hold a cumulative 2-minute plank before midnight." },
  { title: "30 Jumping Jacks + 20 Squats", description: "Quick 3-minute reset to prove you showed up today." },
];

function getWeekMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function makeWeekMeta(monday: Date): WeekMeta {
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = (dt: Date) =>
    dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return {
    id: monday.toISOString().slice(0, 10),
    label: `${fmt(monday)} – ${fmt(sunday)}`,
  };
}

function formatDuration(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export default function Home() {
  // Auth state
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loginName, setLoginName] = useState("");
  const [loginHandle, setLoginHandle] = useState("");
  const [authChecked, setAuthChecked] = useState(false);

  // Navigation & Weeks
  const [view, setView] = useState<View>("overview");
  const [weeks, setWeeks] = useState<WeekMeta[]>([]);
  const [selectedWeekId, setSelectedWeekId] = useState<string>("");

  // Voice / Input state
  const [mode, setMode] = useState<Mode>("log");
  const [text, setText] = useState("Aaj 45 minute gym, 3 sets bench press 60 kg");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");

  // Account data
  const [routinesByWeek, setRoutinesByWeek] = useState<Record<string, RoutineDay[]>>({});
  const [logs, setLogs] = useState<LoggedWorkout[]>([]);
  const [pendingLog, setPendingLog] = useState<ParsedLog | null>(null);
  const [selectedLogDay, setSelectedLogDay] = useState<string>(() => {
    const idx = new Date().getDay();
    return DAYS[idx === 0 ? 6 : idx - 1];
  });
  const [activeDare, setActiveDare] = useState<Dare | null>(null);
  const [buddyName, setBuddyName] = useState("Aarav");
  const [hydrated, setHydrated] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Check if user is already logged in
  useEffect(() => {
    try {
      const savedUser = localStorage.getItem("vouch_current_user");
      if (savedUser) setUser(JSON.parse(savedUser));
    } catch {
      // ignore
    } finally {
      setAuthChecked(true);
    }
  }, []);

  // Load user-specific data once logged in
  useEffect(() => {
    if (!user) return;
    const key = `vouch_data_${user.handle.toLowerCase()}`;
    const thisMonday = getWeekMonday(new Date());
    const lastMonday = new Date(thisMonday);
    lastMonday.setDate(thisMonday.getDate() - 7);
    const defaultWeeks = [makeWeekMeta(thisMonday), makeWeekMeta(lastMonday)];

    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        setWeeks(parsed.weeks?.length ? parsed.weeks : defaultWeeks);
        setSelectedWeekId(parsed.weeks?.[0]?.id || defaultWeeks[0].id);
        setRoutinesByWeek(parsed.routinesByWeek || {});
        setLogs(parsed.logs || []);
        setActiveDare(parsed.activeDare || null);
        setBuddyName(parsed.buddyName || "Aarav");
      } else {
        setWeeks(defaultWeeks);
        setSelectedWeekId(defaultWeeks[0].id);
        setRoutinesByWeek({});
        setLogs([]);
        setActiveDare(null);
      }
    } catch {
      setWeeks(defaultWeeks);
      setSelectedWeekId(defaultWeeks[0].id);
    } finally {
      setHydrated(true);
    }
  }, [user]);

  // Save user-specific data whenever it changes
  useEffect(() => {
    if (!user || !hydrated) return;
    const key = `vouch_data_${user.handle.toLowerCase()}`;
    localStorage.setItem(
      key,
      JSON.stringify({ weeks, routinesByWeek, logs, activeDare, buddyName })
    );
  }, [user, hydrated, weeks, routinesByWeek, logs, activeDare, buddyName]);

  function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    const name = loginName.trim();
    const handle = loginHandle.trim().replace(/^@/, "") || name.toLowerCase().replace(/\s+/g, "");
    if (!name) return;
    const profile: UserProfile = { name, handle };
    localStorage.setItem("vouch_current_user", JSON.stringify(profile));
    setHydrated(false);
    setUser(profile);
  }

  function handleLogout() {
    localStorage.removeItem("vouch_current_user");
    setUser(null);
    setHydrated(false);
    setLoginName("");
    setLoginHandle("");
  }

  function addNewWeek() {
    const earliest = weeks.reduce((min, w) => (w.id < min ? w.id : min), weeks[0]?.id || "");
    const base = earliest ? new Date(earliest + "T00:00:00") : getWeekMonday(new Date());
    base.setDate(base.getDate() - 7);
    const meta = makeWeekMeta(base);
    if (!weeks.some((w) => w.id === meta.id)) {
      setWeeks((prev) => [...prev, meta].sort((a, b) => (a.id < b.id ? 1 : -1)));
    }
    setSelectedWeekId(meta.id);
  }

  // Current week derived data
  const currentRoutine = routinesByWeek[selectedWeekId] || null;
  const weekLogs = useMemo(
    () => logs.filter((l) => l.weekId === selectedWeekId),
    [logs, selectedWeekId]
  );

  // Per-sport stats (for current week + all-time + streak)
  const sportStats = useMemo(() => {
    return SPORTS.map((sport) => {
      const sportWeekLogs = weekLogs.filter((l) => l.sport === sport);
      const sportAllLogs = logs.filter((l) => l.sport === sport);

      const weekMinutes = sportWeekLogs.reduce((s, l) => s + (Number(l.duration_minutes) || 0), 0);
      const totalMinutes = sportAllLogs.reduce((s, l) => s + (Number(l.duration_minutes) || 0), 0);
      const weekDays = new Set(sportWeekLogs.map((l) => l.dayName)).size;
      const totalDays = new Set(sportAllLogs.map((l) => `${l.weekId}_${l.dayName}`)).size;

      // Consecutive-day streak within active weeks (sorted newest first)
      const activeDayKeys = new Set(sportAllLogs.map((l) => `${l.weekId}_${l.dayName}`));
      let weekStreak = 0;
      for (const w of weeks) {
        const playedInWeek = sportAllLogs.some((l) => l.weekId === w.id);
        if (playedInWeek) weekStreak++;
        else if (weekStreak > 0) break;
      }

      return {
        sport,
        weekMinutes,
        totalMinutes,
        weekDays,
        totalDays,
        weekStreak,
        sessions: sportAllLogs.length,
        hasAny: activeDayKeys.size > 0,
      };
    });
  }, [logs, weekLogs, weeks]);

  const totalWeekMinutes = weekLogs.reduce((s, l) => s + (Number(l.duration_minutes) || 0), 0);
  const overallDaysLogged = new Set(logs.map((l) => `${l.weekId}_${l.dayName}`)).size;
  const activeWeekLabel = weeks.find((w) => w.id === selectedWeekId)?.label || "";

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
      const res = await fetch("/api/voice", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong");

      setTranscript(data.transcript || "");
      if (mode === "routine") {
        setRoutinesByWeek((prev) => ({
          ...prev,
          [selectedWeekId]: data.parsed?.days || [],
        }));
        setView("routine");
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
    if (!pendingLog) return;
    const newEntry: LoggedWorkout = {
      ...pendingLog,
      id: Date.now().toString(),
      dayName: selectedLogDay,
      weekId: selectedWeekId,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      vouched: false,
    };
    setLogs((prev) => [newEntry, ...prev]);
    setPendingLog(null);
  }

  function toggleVouch(id: string) {
    setLogs((prev) =>
      prev.map((l) => (l.id === id ? { ...l, vouched: !l.vouched } : l))
    );
  }

  function deleteLog(id: string) {
    setLogs((prev) => prev.filter((l) => l.id !== id));
  }

  function borrowDare() {
    const pick = DARE_POOL[Math.floor(Math.random() * DARE_POOL.length)];
    setActiveDare({
      id: Date.now().toString(),
      title: pick.title,
      description: pick.description,
      fromBuddy: buddyName,
      status: "active",
    });
  }

  function completeDare() {
    if (!activeDare) return;
    setActiveDare({ ...activeDare, status: "completed" });
  }

  if (!authChecked) return null;

  // --- LOGIN SCREEN ---
  if (!user) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem",
          background:
            "radial-gradient(ellipse at top, #1e293b 0%, #0b1120 55%, #060913 100%)",
          color: "#f8fafc",
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 420,
            background: "rgba(15, 23, 42, 0.85)",
            border: "1px solid rgba(148, 163, 184, 0.18)",
            borderRadius: 24,
            padding: "2.25rem 2rem",
            boxShadow: "0 24px 60px rgba(0, 0, 0, 0.45)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.7rem", marginBottom: "0.75rem" }}>
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: "linear-gradient(135deg, #22c55e, #0ea5e9)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                fontSize: "1.25rem",
                color: "#060913",
              }}
            >
              V
            </span>
            <h1 style={{ fontSize: "1.85rem", fontWeight: 800, margin: 0 }}>Vouch</h1>
          </div>
          <p style={{ color: "#94a3b8", fontSize: "0.92rem", margin: "0 0 1.75rem" }}>
            Sign in to track your weekly routines, sport-specific streaks, and buddy dares.
          </p>

          <form onSubmit={handleLogin} style={{ display: "grid", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, color: "#cbd5e1", marginBottom: "0.4rem" }}>
                Your Name
              </label>
              <input
                required
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                placeholder="e.g. Gitika"
                style={{
                  width: "100%",
                  padding: "0.8rem 0.95rem",
                  borderRadius: 12,
                  border: "1px solid rgba(148, 163, 184, 0.22)",
                  background: "rgba(2, 6, 23, 0.7)",
                  color: "#f8fafc",
                  fontSize: "0.95rem",
                  boxSizing: "border-box",
                  outline: "none",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, color: "#cbd5e1", marginBottom: "0.4rem" }}>
                Username / Handle (optional)
              </label>
              <input
                value={loginHandle}
                onChange={(e) => setLoginHandle(e.target.value)}
                placeholder="e.g. gitika26"
                style={{
                  width: "100%",
                  padding: "0.8rem 0.95rem",
                  borderRadius: 12,
                  border: "1px solid rgba(148, 163, 184, 0.22)",
                  background: "rgba(2, 6, 23, 0.7)",
                  color: "#f8fafc",
                  fontSize: "0.95rem",
                  boxSizing: "border-box",
                  outline: "none",
                }}
              />
            </div>

            <button
              type="submit"
              style={{
                marginTop: "0.4rem",
                width: "100%",
                padding: "0.88rem",
                borderRadius: 12,
                border: "none",
                background: "linear-gradient(135deg, #22c55e, #0ea5e9)",
                color: "#052e16",
                fontWeight: 800,
                fontSize: "0.98rem",
                cursor: "pointer",
              }}
            >
              Enter Vouch →
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- MAIN APP WITH SIDEBAR ---
  const NAV_ITEMS: { id: View; label: string; emoji: string }[] = [
    { id: "overview", label: "Overview", emoji: "📊" },
    { id: "log", label: "Log Workout", emoji: "🎙️" },
    { id: "routine", label: "Weekly Routine", emoji: "📅" },
    { id: "sports", label: "Sport Streaks", emoji: "🔥" },
    { id: "buddy", label: "Buddy & Dares", emoji: "🤝" },
  ];

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        background:
          "radial-gradient(ellipse at top left, #1e293b 0%, #0b1120 55%, #060913 100%)",
        color: "#f8fafc",
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {/* LEFT SIDEBAR */}
      <aside
        style={{
          width: 260,
          flexShrink: 0,
          background: "rgba(9, 14, 26, 0.92)",
          borderRight: "1px solid rgba(148, 163, 184, 0.14)",
          padding: "1.5rem 1rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
        }}
      >
        {/* Brand */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", padding: "0 0.4rem" }}>
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              background: "linear-gradient(135deg, #22c55e, #0ea5e9)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              color: "#060913",
            }}
          >
            V
          </span>
          <div>
            <div style={{ fontWeight: 800, fontSize: "1.2rem", lineHeight: 1.1 }}>Vouch</div>
            <div style={{ fontSize: "0.7rem", color: "#64748b" }}>@{user.handle}</div>
          </div>
        </div>

        {/* Navigation */}
        <nav style={{ display: "grid", gap: "0.25rem" }}>
          <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#64748b", padding: "0 0.6rem 0.35rem" }}>
            Menu
          </div>
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  if (item.id === "routine") switchMode("routine");
                  if (item.id === "log") switchMode("log");
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.65rem",
                  width: "100%",
                  padding: "0.65rem 0.8rem",
                  borderRadius: 10,
                  border: "none",
                  cursor: "pointer",
                  textAlign: "left",
                  fontSize: "0.9rem",
                  fontWeight: active ? 700 : 500,
                  background: active ? "rgba(56, 189, 248, 0.14)" : "transparent",
                  color: active ? "#38bdf8" : "#cbd5e1",
                }}
              >
                <span>{item.emoji}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Week Selector */}
        <div style={{ flex: 1, overflowY: "auto" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "0 0.6rem 0.45rem",
            }}
          >
            <span style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#64748b" }}>
              Weeks
            </span>
            <button
              type="button"
              onClick={addNewWeek}
              style={{
                background: "rgba(148, 163, 184, 0.14)",
                border: "none",
                color: "#cbd5e1",
                fontSize: "0.7rem",
                fontWeight: 600,
                padding: "0.2rem 0.5rem",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              + Older Week
            </button>
          </div>
          <div style={{ display: "grid", gap: "0.3rem" }}>
            {weeks.map((w) => {
              const active = w.id === selectedWeekId;
              const count = logs.filter((l) => l.weekId === w.id).length;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedWeekId(w.id)}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.6rem 0.75rem",
                    borderRadius: 10,
                    border: `1px solid ${active ? "rgba(74, 222, 128, 0.45)" : "transparent"}`,
                    background: active ? "rgba(34, 197, 94, 0.12)" : "transparent",
                    color: active ? "#4ade80" : "#94a3b8",
                    fontSize: "0.82rem",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                  }}
                >
                  <span>{w.label}</span>
                  {count > 0 && (
                    <span
                      style={{
                        fontSize: "0.7rem",
                        padding: "0.1rem 0.45rem",
                        borderRadius: 999,
                        background: "rgba(148, 163, 184, 0.18)",
                        color: "#e2e8f0",
                      }}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* User Footer */}
        <div
          style={{
            borderTop: "1px solid rgba(148, 163, 184, 0.14)",
            paddingTop: "0.9rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontSize: "0.86rem", fontWeight: 700 }}>{user.name}</div>
            <div style={{ fontSize: "0.72rem", color: "#4ade80" }}>🔥 {overallDaysLogged} active days</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              background: "rgba(248, 113, 113, 0.12)",
              border: "1px solid rgba(248, 113, 113, 0.3)",
              color: "#fca5a5",
              fontSize: "0.74rem",
              fontWeight: 600,
              padding: "0.35rem 0.65rem",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            Log out
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main style={{ flex: 1, padding: "2rem 2.25rem 4rem", maxWidth: 880, width: "100%" }}>
        {/* Page Header */}
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "1.75rem", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <div style={{ fontSize: "0.78rem", color: "#38bdf8", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Week: {activeWeekLabel}
            </div>
            <h1 style={{ fontSize: "1.75rem", fontWeight: 800, margin: "0.2rem 0 0" }}>
              {NAV_ITEMS.find((n) => n.id === view)?.label}
            </h1>
          </div>
          <div style={{ display: "flex", gap: "0.75rem" }}>
            <div style={{ background: "rgba(15, 23, 42, 0.75)", border: "1px solid rgba(148, 163, 184, 0.18)", borderRadius: 12, padding: "0.55rem 0.95rem", textAlign: "center" }}>
              <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "#4ade80" }}>{formatDuration(totalWeekMinutes)}</div>
              <div style={{ fontSize: "0.68rem", color: "#94a3b8", textTransform: "uppercase" }}>This Week</div>
            </div>
            <div style={{ background: "rgba(15, 23, 42, 0.75)", border: "1px solid rgba(148, 163, 184, 0.18)", borderRadius: 12, padding: "0.55rem 0.95rem", textAlign: "center" }}>
              <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "#38bdf8" }}>{weekLogs.length}</div>
              <div style={{ fontSize: "0.68rem", color: "#94a3b8", textTransform: "uppercase" }}>Sessions</div>
            </div>
          </div>
        </header>

        {/* --- SPORT STREAKS CARDS (Shown on Overview & Sport Streaks) --- */}
        {(view === "overview" || view === "sports") && (
          <section style={{ marginBottom: "1.75rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 700, margin: "0 0 0.75rem", color: "#e2e8f0" }}>
              Sport-by-Sport Streaks &amp; Time
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: "0.85rem" }}>
              {sportStats.map((st) => {
                const meta = SPORT_META[st.sport];
                return (
                  <div
                    key={st.sport}
                    style={{
                      background: "rgba(15, 23, 42, 0.78)",
                      border: `1px solid ${meta.border}`,
                      borderRadius: 16,
                      padding: "1.1rem",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.98rem", color: meta.color }}>
                        {meta.emoji} {meta.label}
                      </span>
                      <span style={{ fontSize: "0.75rem", fontWeight: 700, padding: "0.2rem 0.55rem", borderRadius: 999, background: meta.bg, color: meta.color }}>
                        🔥 {st.weekStreak}w streak
                      </span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                      <div>
                        <div style={{ fontSize: "0.7rem", color: "#64748b" }}>This Week</div>
                        <div style={{ fontSize: "1rem", fontWeight: 800 }}>
                          {st.weekDays}d · {formatDuration(st.weekMinutes)}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.7rem", color: "#64748b" }}>All Time</div>
                        <div style={{ fontSize: "1rem", fontWeight: 800, color: "#cbd5e1" }}>
                          {st.totalDays}d · {formatDuration(st.totalMinutes)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* --- VOICE / TEXT INPUT (Shown on Log & Routine) --- */}
        {(view === "log" || view === "routine") && (
          <section
            style={{
              background: "rgba(15, 23, 42, 0.75)",
              border: "1px solid rgba(148, 163, 184, 0.16)",
              borderRadius: 18,
              padding: "1.25rem",
              marginBottom: "1.5rem",
            }}
          >
            <form onSubmit={handleTextSubmit}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.6rem", flexWrap: "wrap", gap: "0.5rem" }}>
                <label style={{ fontSize: "0.9rem", fontWeight: 600, color: "#cbd5e1" }}>
                  {mode === "routine"
                    ? `Build routine for ${activeWeekLabel}`
                    : `Log workout for ${activeWeekLabel}`}
                </label>
                {mode === "log" && (
                  <select
                    value={selectedLogDay}
                    onChange={(e) => setSelectedLogDay(e.target.value)}
                    style={{
                      background: "rgba(2, 6, 23, 0.8)",
                      border: "1px solid rgba(148, 163, 184, 0.25)",
                      color: "#e2e8f0",
                      borderRadius: 8,
                      padding: "0.3rem 0.6rem",
                      fontSize: "0.82rem",
                    }}
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                style={{
                  width: "100%",
                  padding: "0.85rem 1rem",
                  borderRadius: 12,
                  border: "1px solid rgba(148, 163, 184, 0.2)",
                  background: "rgba(2, 6, 23, 0.65)",
                  color: "#f8fafc",
                  fontSize: "0.95rem",
                  boxSizing: "border-box",
                  outline: "none",
                }}
              />

              <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.85rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={toggleRecording}
                  disabled={loading}
                  style={{
                    flex: "1 1 160px",
                    padding: "0.75rem 1.2rem",
                    borderRadius: 12,
                    border: "none",
                    cursor: "pointer",
                    fontWeight: 700,
                    background: recording
                      ? "linear-gradient(135deg, #ef4444, #dc2626)"
                      : "linear-gradient(135deg, #6366f1, #8b5cf6)",
                    color: "#fff",
                  }}
                >
                  {recording ? "⏹ Stop Recording" : "🎙️ Speak (Saaras v4)"}
                </button>
                <button
                  type="submit"
                  disabled={loading || recording}
                  style={{
                    flex: "1 1 160px",
                    padding: "0.75rem 1.2rem",
                    borderRadius: 12,
                    border: "none",
                    cursor: "pointer",
                    fontWeight: 700,
                    background: "linear-gradient(135deg, #22c55e, #16a34a)",
                    color: "#052e16",
                  }}
                >
                  {loading ? "Processing..." : "Run from Text →"}
                </button>
              </div>
            </form>

            {transcript && (
              <div style={{ marginTop: "0.9rem", fontSize: "0.86rem", color: "#bae6fd" }}>
                <strong>Heard:</strong> <em>&ldquo;{transcript}&rdquo;</em>
              </div>
            )}
            {error && (
              <div style={{ marginTop: "0.9rem", fontSize: "0.86rem", color: "#fca5a5" }}>
                <strong>Error:</strong> {error}
              </div>
            )}
          </section>
        )}

        {/* Confirm Log Card */}
        {mode === "log" && pendingLog && (
          <section
            style={{
              marginBottom: "1.5rem",
              padding: "1.25rem",
              background: "rgba(15, 23, 42, 0.9)",
              border: "1px solid rgba(56, 189, 248, 0.45)",
              borderRadius: 16,
            }}
          >
            <div style={{ fontWeight: 700, color: "#38bdf8", marginBottom: "0.6rem" }}>
              Confirm Log for {selectedLogDay}
            </div>
            <div style={{ fontSize: "0.95rem", marginBottom: "0.9rem" }}>
              {SPORT_META[pendingLog.sport]?.emoji} <strong>{SPORT_META[pendingLog.sport]?.label}</strong> ·{" "}
              {pendingLog.duration_minutes} mins — {pendingLog.details?.summary}
            </div>
            <button
              type="button"
              onClick={confirmLog}
              style={{
                width: "100%",
                padding: "0.75rem",
                borderRadius: 10,
                border: "none",
                background: "#22c55e",
                color: "#052e16",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Save Workout Log
            </button>
          </section>
        )}

        {/* --- WEEKLY ROUTINE LIST --- */}
        {(view === "routine" || view === "overview") && (
          <section style={{ marginBottom: "1.75rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 700, margin: "0 0 0.75rem" }}>
              Weekly Routine ({activeWeekLabel})
            </h2>
            {!currentRoutine || currentRoutine.length === 0 ? (
              <div style={{ padding: "1.1rem", borderRadius: 14, background: "rgba(15, 23, 42, 0.55)", border: "1px solid rgba(148, 163, 184, 0.14)", color: "#94a3b8", fontSize: "0.9rem" }}>
                No routine built for this week yet. Go to <strong>Weekly Routine</strong> in the sidebar to speak or type your plan.
              </div>
            ) : (
              <div style={{ display: "grid", gap: "0.55rem" }}>
                {currentRoutine.map((item) => {
                  const meta = item.sport ? SPORT_META[item.sport] : null;
                  const logged = weekLogs.some((l) => l.dayName === item.day);
                  return (
                    <div
                      key={item.day}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "0.8rem 1rem",
                        borderRadius: 12,
                        background: logged ? "rgba(34, 197, 94, 0.1)" : "rgba(30, 41, 59, 0.55)",
                        border: `1px solid ${logged ? "rgba(74, 222, 128, 0.35)" : "rgba(148, 163, 184, 0.14)"}`,
                      }}
                    >
                      <div>
                        <span style={{ fontWeight: 700 }}>{item.day}</span>{" "}
                        <span style={{ color: "#94a3b8", fontSize: "0.86rem" }}>
                          — {item.is_rest_day ? "Rest Day" : item.session_name}
                        </span>
                      </div>
                      <span style={{ fontSize: "0.78rem", fontWeight: 600, color: meta ? meta.color : "#94a3b8" }}>
                        {logged ? "✅ Done · " : ""}
                        {item.is_rest_day ? "💤 Protected" : `${meta?.emoji} ${meta?.label} · ${item.minutes}m`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* --- RECENT WORKOUT LOGS --- */}
        {(view === "overview" || view === "log") && weekLogs.length > 0 && (
          <section style={{ marginBottom: "1.75rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 700, margin: "0 0 0.75rem" }}>
              Logged Workouts ({activeWeekLabel})
            </h2>
            <div style={{ display: "grid", gap: "0.55rem" }}>
              {weekLogs.map((log) => {
                const meta = SPORT_META[log.sport];
                return (
                  <div
                    key={log.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.75rem",
                      padding: "0.85rem 1rem",
                      borderRadius: 12,
                      background: "rgba(30, 41, 59, 0.55)",
                      border: "1px solid rgba(148, 163, 184, 0.15)",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.94rem" }}>
                        {meta?.emoji} {meta?.label} · {log.duration_minutes}m ({log.dayName})
                      </div>
                      <div style={{ fontSize: "0.82rem", color: "#94a3b8" }}>
                        {log.details?.summary} · {log.timestamp}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "0.45rem" }}>
                      <button
                        type="button"
                        onClick={() => toggleVouch(log.id)}
                        style={{
                          padding: "0.35rem 0.7rem",
                          borderRadius: 999,
                          border: `1px solid ${log.vouched ? "rgba(74, 222, 128, 0.5)" : "rgba(148, 163, 184, 0.25)"}`,
                          background: log.vouched ? "rgba(34, 197, 94, 0.16)" : "transparent",
                          color: log.vouched ? "#4ade80" : "#cbd5e1",
                          fontSize: "0.76rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {log.vouched ? "✓ Vouched" : "Vouch"}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteLog(log.id)}
                        title="Delete log"
                        style={{
                          padding: "0.35rem 0.55rem",
                          borderRadius: 8,
                          border: "1px solid rgba(248, 113, 113, 0.25)",
                          background: "rgba(127, 29, 29, 0.2)",
                          color: "#fca5a5",
                          fontSize: "0.76rem",
                          cursor: "pointer",
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* --- BUDDY & DARES --- */}
        {view === "buddy" && (
          <section
            style={{
              background: "rgba(15, 23, 42, 0.78)",
              border: "1px solid rgba(167, 139, 250, 0.3)",
              borderRadius: 18,
              padding: "1.35rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1rem" }}>
              <div>
                <div style={{ fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "#a78bfa", fontWeight: 700 }}>
                  Accountability Buddy
                </div>
                <input
                  value={buddyName}
                  onChange={(e) => setBuddyName(e.target.value)}
                  style={{
                    marginTop: "0.25rem",
                    background: "rgba(2, 6, 23, 0.7)",
                    border: "1px solid rgba(148, 163, 184, 0.2)",
                    color: "#f8fafc",
                    borderRadius: 8,
                    padding: "0.4rem 0.65rem",
                    fontSize: "0.98rem",
                    fontWeight: 700,
                  }}
                />
              </div>
              <button
                type="button"
                onClick={borrowDare}
                style={{
                  padding: "0.6rem 1rem",
                  borderRadius: 10,
                  border: "1px solid rgba(167, 139, 250, 0.45)",
                  background: "rgba(167, 139, 250, 0.14)",
                  color: "#ddd6fe",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                ⚡ Borrow a Dare from {buddyName}
              </button>
            </div>

            {activeDare && (
              <div
                style={{
                  padding: "1rem",
                  borderRadius: 12,
                  background: activeDare.status === "completed" ? "rgba(34, 197, 94, 0.12)" : "rgba(167, 139, 250, 0.1)",
                  border: `1px solid ${activeDare.status === "completed" ? "rgba(74, 222, 128, 0.35)" : "rgba(167, 139, 250, 0.3)"}`,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "1rem",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>
                    {activeDare.status === "completed" ? "✅ Completed: " : "🔥 Active Dare: "}
                    {activeDare.title}
                  </div>
                  <div style={{ fontSize: "0.84rem", color: "#cbd5e1", marginTop: 2 }}>
                    {activeDare.description}
                  </div>
                </div>
                {activeDare.status === "active" && (
                  <button
                    type="button"
                    onClick={completeDare}
                    style={{
                      padding: "0.5rem 0.95rem",
                      borderRadius: 8,
                      border: "none",
                      background: "#22c55e",
                      color: "#052e16",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Mark Done
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}