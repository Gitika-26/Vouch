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
  { label: string; emoji: string; color: string; bg: string; border: string; quirk: string }
> = {
  gym: {
    label: "Gym",
    emoji: "🏋️‍♀️",
    color: "#6366f1",
    bg: "rgba(99, 102, 241, 0.11)",
    border: "rgba(99, 102, 241, 0.28)",
    quirk: "picking up heavy things & putting down the stress",
  },
  running: {
    label: "Running",
    emoji: "🏃‍♀️",
    color: "#8b5cf6",
    bg: "rgba(139, 92, 246, 0.11)",
    border: "rgba(139, 92, 246, 0.28)",
    quirk: "main character energy, one kilometer at a time",
  },
  cycling: {
    label: "Cycling",
    emoji: "🚴",
    color: "#4f46e5",
    bg: "rgba(79, 70, 229, 0.1)",
    border: "rgba(79, 70, 229, 0.26)",
    quirk: "chasing wind & pretending hills are flat",
  },
  swimming: {
    label: "Swimming",
    emoji: "🏊‍♀️",
    color: "#7c3aed",
    bg: "rgba(124, 58, 237, 0.11)",
    border: "rgba(124, 58, 237, 0.28)",
    quirk: "mermaid cardio hits different",
  },
};

const DAILY_QUIRKS = [
  "romanticize the sweat — future you is already bragging ✨",
  "zero guilt, pure momentum. even 20 minutes counts 🫧",
  "hot people keep their streaks alive (and drink water) 💧",
  "show up slightly tired, leave wildly proud 🌙",
  "tiny habits, big main-character plot twists 🪻",
];

const DARE_POOL = [
  { title: "50 Pushups Today", description: "Break it into sets, put on a banger playlist, save your streak 🔥" },
  { title: "20-Min Sunset Walk", description: "Fresh air, zero doomscrolling, just vibes & steps 🌅" },
  { title: "2-Minute Plank", description: "Shaking means it's working. Cumulative time totally counts ⏱️" },
  { title: "30 Jumping Jacks + 20 Squats", description: "A 3-minute reset to prove you showed up today ⚡" },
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

  const dailyQuirk = useMemo(
    () => DAILY_QUIRKS[new Date().getDate() % DAILY_QUIRKS.length],
    []
  );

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

  const currentRoutine = routinesByWeek[selectedWeekId] || null;
  const weekLogs = useMemo(
    () => logs.filter((l) => l.weekId === selectedWeekId),
    [logs, selectedWeekId]
  );

  const sportStats = useMemo(() => {
    return SPORTS.map((sport) => {
      const sportWeekLogs = weekLogs.filter((l) => l.sport === sport);
      const sportAllLogs = logs.filter((l) => l.sport === sport);

      const weekMinutes = sportWeekLogs.reduce((s, l) => s + (Number(l.duration_minutes) || 0), 0);
      const totalMinutes = sportAllLogs.reduce((s, l) => s + (Number(l.duration_minutes) || 0), 0);
      const weekDays = new Set(sportWeekLogs.map((l) => l.dayName)).size;
      const totalDays = new Set(sportAllLogs.map((l) => `${l.weekId}_${l.dayName}`)).size;

      let weekStreak = 0;
      for (const w of weeks) {
        const playedInWeek = sportAllLogs.some((l) => l.weekId === w.id);
        if (playedInWeek) weekStreak++;
        else if (weekStreak > 0) break;
      }

      return { sport, weekMinutes, totalMinutes, weekDays, totalDays, weekStreak };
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

  // Shared font + ambient glow stylesheet
  const globalStyles = (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,600;0,700;1,500;1,600;1,700&display=swap');
      .vouch-serif { font-family: 'Playfair Display', Georgia, serif; }
      .vouch-glass {
        background: rgba(255, 255, 255, 0.72);
        backdrop-filter: blur(20px);
        -webkit-backdrop-filter: blur(20px);
        border: 1px solid rgba(129, 140, 248, 0.22);
        box-shadow: 0 12px 40px -12px rgba(99, 102, 241, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.8);
      }
      .vouch-glow-bg {
        background-color: #f6f5ff;
        background-image:
          radial-gradient(at 10% 12%, rgba(199, 210, 254, 0.75) 0px, transparent 52%),
          radial-gradient(at 88% 8%, rgba(221, 214, 254, 0.7) 0px, transparent 48%),
          radial-gradient(at 78% 82%, rgba(196, 181, 253, 0.45) 0px, transparent 52%),
          radial-gradient(at 18% 86%, rgba(165, 180, 252, 0.38) 0px, transparent 50%);
      }
      .vouch-btn-indigo {
        background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
        color: #ffffff;
        box-shadow: 0 8px 24px -6px rgba(99, 102, 241, 0.45);
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }
      .vouch-btn-indigo:hover {
        transform: translateY(-1px);
        box-shadow: 0 12px 28px -6px rgba(99, 102, 241, 0.55);
      }
    `}</style>
  );

  // --- LOGIN SCREEN ---
  if (!user) {
    return (
      <div
        className="vouch-glow-bg"
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem",
          color: "#1e1b4b",
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        {globalStyles}
        <div
          className="vouch-glass"
          style={{
            width: "100%",
            maxWidth: 440,
            borderRadius: 28,
            padding: "2.5rem 2.25rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.65rem" }}>
            <span
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: "linear-gradient(135deg, #6366f1, #a78bfa)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                fontSize: "1.35rem",
                color: "#fff",
                boxShadow: "0 10px 25px -5px rgba(99, 102, 241, 0.45)",
              }}
            >
              V
            </span>
            <h1 className="vouch-serif" style={{ fontSize: "2.2rem", fontStyle: "italic", fontWeight: 700, margin: 0, color: "#312e81" }}>
              Vouch.
            </h1>
          </div>

          <p className="vouch-serif" style={{ fontStyle: "italic", color: "#4f46e5", fontSize: "1.02rem", margin: "0 0 1.65rem" }}>
            &ldquo;{dailyQuirk}&rdquo;
          </p>

          <form onSubmit={handleLogin} style={{ display: "grid", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "#4338ca", marginBottom: "0.4rem" }}>
                Your Name ✨
              </label>
              <input
                required
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                placeholder="e.g. Gitika"
                style={{
                  width: "100%",
                  padding: "0.82rem 1rem",
                  borderRadius: 14,
                  border: "1px solid rgba(129, 140, 248, 0.35)",
                  background: "rgba(255, 255, 255, 0.85)",
                  color: "#1e1b4b",
                  fontSize: "0.95rem",
                  boxSizing: "border-box",
                  outline: "none",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "#4338ca", marginBottom: "0.4rem" }}>
                Username / Handle <span style={{ fontStyle: "italic", fontWeight: 400, color: "#818cf8" }}>(optional)</span>
              </label>
              <input
                value={loginHandle}
                onChange={(e) => setLoginHandle(e.target.value)}
                placeholder="e.g. gitika26"
                style={{
                  width: "100%",
                  padding: "0.82rem 1rem",
                  borderRadius: 14,
                  border: "1px solid rgba(129, 140, 248, 0.35)",
                  background: "rgba(255, 255, 255, 0.85)",
                  color: "#1e1b4b",
                  fontSize: "0.95rem",
                  boxSizing: "border-box",
                  outline: "none",
                }}
              />
            </div>

            <button
              type="submit"
              className="vouch-btn-indigo"
              style={{
                marginTop: "0.45rem",
                width: "100%",
                padding: "0.92rem",
                borderRadius: 14,
                border: "none",
                fontWeight: 700,
                fontSize: "0.98rem",
                cursor: "pointer",
              }}
            >
              Step Into Your Era →
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- MAIN APP WITH SIDEBAR ---
  const NAV_ITEMS: { id: View; label: string; emoji: string }[] = [
    { id: "overview", label: "Overview", emoji: "✨" },
    { id: "log", label: "Log Workout", emoji: "🎙️" },
    { id: "routine", label: "Weekly Routine", emoji: "🗓️" },
    { id: "sports", label: "Sport Streaks", emoji: "🪻" },
    { id: "buddy", label: "Buddy & Dares", emoji: "🤝" },
  ];

  return (
    <div
      className="vouch-glow-bg"
      style={{
        minHeight: "100vh",
        display: "flex",
        color: "#1e1b4b",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {globalStyles}

      {/* LEFT SIDEBAR */}
      <aside
        style={{
          width: 268,
          flexShrink: 0,
          background: "rgba(255, 255, 255, 0.62)",
          backdropFilter: "blur(24px)",
          borderRight: "1px solid rgba(129, 140, 248, 0.2)",
          padding: "1.6rem 1.05rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
        }}
      >
        {/* Brand */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", padding: "0 0.45rem" }}>
          <span
            style={{
              width: 36,
              height: 36,
              borderRadius: 11,
              background: "linear-gradient(135deg, #6366f1, #a78bfa)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              color: "#fff",
              boxShadow: "0 6px 18px -4px rgba(99, 102, 241, 0.45)",
            }}
          >
            V
          </span>
          <div>
            <div className="vouch-serif" style={{ fontWeight: 700, fontStyle: "italic", fontSize: "1.4rem", lineHeight: 1.05, color: "#312e81" }}>
              Vouch.
            </div>
            <div style={{ fontSize: "0.72rem", color: "#6366f1", fontWeight: 500 }}>@{user.handle}</div>
          </div>
        </div>

        {/* Navigation */}
        <nav style={{ display: "grid", gap: "0.3rem" }}>
          <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#818cf8", padding: "0 0.65rem 0.35rem" }}>
            Spaces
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
                  padding: "0.68rem 0.85rem",
                  borderRadius: 12,
                  border: active ? "1px solid rgba(99, 102, 241, 0.28)" : "1px solid transparent",
                  cursor: "pointer",
                  textAlign: "left",
                  fontSize: "0.9rem",
                  fontWeight: active ? 700 : 500,
                  background: active
                    ? "linear-gradient(135deg, rgba(99,102,241,0.14), rgba(167,139,250,0.14))"
                    : "transparent",
                  color: active ? "#4338ca" : "#475569",
                  boxShadow: active ? "0 4px 14px -4px rgba(99, 102, 241, 0.18)" : "none",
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 0.65rem 0.45rem" }}>
            <span style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#818cf8" }}>
              Your Weeks
            </span>
            <button
              type="button"
              onClick={addNewWeek}
              style={{
                background: "rgba(99, 102, 241, 0.1)",
                border: "1px solid rgba(99, 102, 241, 0.22)",
                color: "#4f46e5",
                fontSize: "0.7rem",
                fontWeight: 600,
                padding: "0.22rem 0.55rem",
                borderRadius: 8,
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
                    padding: "0.6rem 0.8rem",
                    borderRadius: 11,
                    border: `1px solid ${active ? "rgba(139, 92, 246, 0.38)" : "transparent"}`,
                    background: active ? "rgba(255, 255, 255, 0.85)" : "transparent",
                    color: active ? "#4f46e5" : "#64748b",
                    fontSize: "0.82rem",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                    boxShadow: active ? "0 4px 12px -4px rgba(99, 102, 241, 0.2)" : "none",
                  }}
                >
                  <span>{w.label}</span>
                  {count > 0 && (
                    <span
                      style={{
                        fontSize: "0.68rem",
                        fontWeight: 700,
                        padding: "0.12rem 0.48rem",
                        borderRadius: 999,
                        background: "rgba(99, 102, 241, 0.14)",
                        color: "#4f46e5",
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
            borderTop: "1px solid rgba(129, 140, 248, 0.2)",
            paddingTop: "0.95rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#312e81" }}>{user.name}</div>
            <div className="vouch-serif" style={{ fontSize: "0.78rem", fontStyle: "italic", color: "#6366f1" }}>
              🔥 {overallDaysLogged} glowing days
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              background: "rgba(255, 255, 255, 0.7)",
              border: "1px solid rgba(129, 140, 248, 0.3)",
              color: "#4f46e5",
              fontSize: "0.74rem",
              fontWeight: 600,
              padding: "0.35rem 0.7rem",
              borderRadius: 9,
              cursor: "pointer",
            }}
          >
            Log out
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main style={{ flex: 1, padding: "2.25rem 2.5rem 4rem", maxWidth: 900, width: "100%" }}>
        {/* Page Header */}
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "1.75rem", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <div style={{ fontSize: "0.76rem", color: "#6366f1", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em" }}>
              Week of {activeWeekLabel}
            </div>
            <h1 className="vouch-serif" style={{ fontSize: "2.15rem", fontStyle: "italic", fontWeight: 700, margin: "0.15rem 0 0", color: "#312e81" }}>
              {NAV_ITEMS.find((n) => n.id === view)?.label}
            </h1>
            <p className="vouch-serif" style={{ fontStyle: "italic", color: "#64748b", fontSize: "0.95rem", margin: "0.25rem 0 0" }}>
              {dailyQuirk}
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.75rem" }}>
            <div className="vouch-glass" style={{ borderRadius: 16, padding: "0.65rem 1.15rem", textAlign: "center" }}>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#4f46e5" }}>{formatDuration(totalWeekMinutes)}</div>
              <div style={{ fontSize: "0.68rem", color: "#64748b", textTransform: "uppercase", fontWeight: 600 }}>This Week</div>
            </div>
            <div className="vouch-glass" style={{ borderRadius: 16, padding: "0.65rem 1.15rem", textAlign: "center" }}>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#7c3aed" }}>{weekLogs.length}</div>
              <div style={{ fontSize: "0.68rem", color: "#64748b", textTransform: "uppercase", fontWeight: 600 }}>Sessions</div>
            </div>
          </div>
        </header>

        {/* --- SPORT STREAKS CARDS --- */}
        {(view === "overview" || view === "sports") && (
          <section style={{ marginBottom: "1.85rem" }}>
            <h2 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "0 0 0.85rem", color: "#4338ca", letterSpacing: "0.02em" }}>
              Your Sport Streaks &amp; Time ✨
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: "0.9rem" }}>
              {sportStats.map((st) => {
                const meta = SPORT_META[st.sport];
                return (
                  <div
                    key={st.sport}
                    className="vouch-glass"
                    style={{
                      borderRadius: 20,
                      padding: "1.15rem 1.2rem",
                      border: `1px solid ${meta.border}`,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.45rem" }}>
                      <span style={{ fontWeight: 700, fontSize: "1rem", color: "#312e81" }}>
                        {meta.emoji} {meta.label}
                      </span>
                      <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "0.22rem 0.6rem", borderRadius: 999, background: meta.bg, color: meta.color }}>
                        🔥 {st.weekStreak}w
                      </span>
                    </div>
                    <div className="vouch-serif" style={{ fontSize: "0.76rem", fontStyle: "italic", color: "#6366f1", marginBottom: "0.85rem" }}>
                      {meta.quirk}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                      <div>
                        <div style={{ fontSize: "0.68rem", color: "#64748b", fontWeight: 600 }}>THIS WEEK</div>
                        <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "#312e81" }}>
                          {st.weekDays}d · {formatDuration(st.weekMinutes)}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.68rem", color: "#64748b", fontWeight: 600 }}>ALL TIME</div>
                        <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "#4f46e5" }}>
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

        {/* --- VOICE / TEXT INPUT --- */}
        {(view === "log" || view === "routine") && (
          <section
            className="vouch-glass"
            style={{
              borderRadius: 22,
              padding: "1.4rem",
              marginBottom: "1.5rem",
            }}
          >
            <form onSubmit={handleTextSubmit}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.65rem", flexWrap: "wrap", gap: "0.5rem" }}>
                <label className="vouch-serif" style={{ fontSize: "1.05rem", fontStyle: "italic", fontWeight: 600, color: "#312e81" }}>
                  {mode === "routine"
                    ? `Manifest your routine for ${activeWeekLabel} ✨`
                    : `Tell me how you moved today (English / Hinglish) 🎙️`}
                </label>
                {mode === "log" && (
                  <select
                    value={selectedLogDay}
                    onChange={(e) => setSelectedLogDay(e.target.value)}
                    style={{
                      background: "rgba(255, 255, 255, 0.88)",
                      border: "1px solid rgba(129, 140, 248, 0.35)",
                      color: "#312e81",
                      borderRadius: 10,
                      padding: "0.35rem 0.7rem",
                      fontSize: "0.82rem",
                      fontWeight: 600,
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
                  padding: "0.9rem 1.05rem",
                  borderRadius: 14,
                  border: "1px solid rgba(129, 140, 248, 0.3)",
                  background: "rgba(255, 255, 255, 0.85)",
                  color: "#1e1b4b",
                  fontSize: "0.95rem",
                  boxSizing: "border-box",
                  outline: "none",
                }}
              />

              <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.95rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={toggleRecording}
                  disabled={loading}
                  className={recording ? "" : "vouch-btn-indigo"}
                  style={{
                    flex: "1 1 170px",
                    padding: "0.8rem 1.25rem",
                    borderRadius: 13,
                    border: "none",
                    cursor: "pointer",
                    fontWeight: 700,
                    background: recording
                      ? "linear-gradient(135deg, #f43f5e, #e11d48)"
                      : undefined,
                    color: "#fff",
                  }}
                >
                  {recording ? "⏹ Stop Recording" : "🎙️ Speak (Saaras v4)"}
                </button>
                <button
                  type="submit"
                  disabled={loading || recording}
                  style={{
                    flex: "1 1 170px",
                    padding: "0.8rem 1.25rem",
                    borderRadius: 13,
                    border: "1px solid rgba(99, 102, 241, 0.3)",
                    cursor: "pointer",
                    fontWeight: 700,
                    background: "rgba(255, 255, 255, 0.9)",
                    color: "#4338ca",
                  }}
                >
                  {loading ? "Working magic..." : "Run from Text →"}
                </button>
              </div>
            </form>

            {transcript && (
              <div style={{ marginTop: "0.9rem", padding: "0.65rem 0.9rem", borderRadius: 11, background: "rgba(99, 102, 241, 0.08)", fontSize: "0.86rem", color: "#4338ca" }}>
                <strong>Heard:</strong> <em className="vouch-serif">&ldquo;{transcript}&rdquo;</em>
              </div>
            )}
            {error && (
              <div style={{ marginTop: "0.9rem", fontSize: "0.86rem", color: "#e11d48" }}>
                <strong>Oops:</strong> {error}
              </div>
            )}
          </section>
        )}

        {/* Confirm Log Card */}
        {mode === "log" && pendingLog && (
          <section
            className="vouch-glass"
            style={{
              marginBottom: "1.5rem",
              padding: "1.3rem",
              borderRadius: 18,
              border: "1px solid rgba(99, 102, 241, 0.45)",
            }}
          >
            <div className="vouch-serif" style={{ fontWeight: 700, fontStyle: "italic", color: "#4f46e5", fontSize: "1.08rem", marginBottom: "0.55rem" }}>
              Look at you go! Confirm for {selectedLogDay} ✨
            </div>
            <div style={{ fontSize: "0.96rem", marginBottom: "0.95rem", color: "#1e1b4b" }}>
              {SPORT_META[pendingLog.sport]?.emoji} <strong>{SPORT_META[pendingLog.sport]?.label}</strong> ·{" "}
              {pendingLog.duration_minutes} mins — {pendingLog.details?.summary}
            </div>
            <button
              type="button"
              onClick={confirmLog}
              className="vouch-btn-indigo"
              style={{
                width: "100%",
                padding: "0.8rem",
                borderRadius: 12,
                border: "none",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Lock It In &amp; Save Log 💅
            </button>
          </section>
        )}

        {/* --- WEEKLY ROUTINE LIST --- */}
        {(view === "routine" || view === "overview") && (
          <section style={{ marginBottom: "1.85rem" }}>
            <h2 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "0 0 0.8rem", color: "#4338ca" }}>
              Weekly Routine · {activeWeekLabel}
            </h2>
            {!currentRoutine || currentRoutine.length === 0 ? (
              <div className="vouch-glass" style={{ padding: "1.2rem", borderRadius: 16, color: "#64748b", fontSize: "0.9rem" }}>
                <span className="vouch-serif" style={{ fontStyle: "italic", color: "#4f46e5" }}>A blank canvas!</span>{" "}
                Hop into <strong>Weekly Routine</strong> in the sidebar to speak or type your plan 🗓️
              </div>
            ) : (
              <div style={{ display: "grid", gap: "0.6rem" }}>
                {currentRoutine.map((item) => {
                  const meta = item.sport ? SPORT_META[item.sport] : null;
                  const logged = weekLogs.some((l) => l.dayName === item.day);
                  return (
                    <div
                      key={item.day}
                      className="vouch-glass"
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "0.85rem 1.15rem",
                        borderRadius: 15,
                        border: logged ? "1px solid rgba(99, 102, 241, 0.45)" : "1px solid rgba(129, 140, 248, 0.2)",
                        background: logged ? "rgba(238, 242, 255, 0.88)" : undefined,
                      }}
                    >
                      <div>
                        <span style={{ fontWeight: 700, color: "#312e81" }}>{item.day}</span>{" "}
                        <span className="vouch-serif" style={{ color: "#64748b", fontStyle: "italic", fontSize: "0.9rem" }}>
                          — {item.is_rest_day ? "Rest & glow up" : item.session_name}
                        </span>
                      </div>
                      <span style={{ fontSize: "0.78rem", fontWeight: 700, color: meta ? meta.color : "#818cf8" }}>
                        {logged ? "✅ Slayed · " : ""}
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
          <section style={{ marginBottom: "1.85rem" }}>
            <h2 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "0 0 0.8rem", color: "#4338ca" }}>
              Logged Workouts · {activeWeekLabel}
            </h2>
            <div style={{ display: "grid", gap: "0.6rem" }}>
              {weekLogs.map((log) => {
                const meta = SPORT_META[log.sport];
                return (
                  <div
                    key={log.id}
                    className="vouch-glass"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.75rem",
                      padding: "0.9rem 1.1rem",
                      borderRadius: 15,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.94rem", color: "#312e81" }}>
                        {meta?.emoji} {meta?.label} · {log.duration_minutes}m{" "}
                        <span style={{ fontWeight: 500, color: "#6366f1" }}>({log.dayName})</span>
                      </div>
                      <div className="vouch-serif" style={{ fontSize: "0.84rem", fontStyle: "italic", color: "#64748b" }}>
                        {log.details?.summary} · {log.timestamp}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "0.45rem" }}>
                      <button
                        type="button"
                        onClick={() => toggleVouch(log.id)}
                        style={{
                          padding: "0.38rem 0.78rem",
                          borderRadius: 999,
                          border: `1px solid ${log.vouched ? "rgba(99, 102, 241, 0.5)" : "rgba(129, 140, 248, 0.3)"}`,
                          background: log.vouched ? "rgba(99, 102, 241, 0.14)" : "rgba(255,255,255,0.7)",
                          color: log.vouched ? "#4f46e5" : "#475569",
                          fontSize: "0.76rem",
                          fontWeight: 700,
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
                          padding: "0.38rem 0.6rem",
                          borderRadius: 9,
                          border: "1px solid rgba(244, 63, 94, 0.25)",
                          background: "rgba(255, 241, 242, 0.85)",
                          color: "#e11d48",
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
            className="vouch-glass"
            style={{
              borderRadius: 22,
              padding: "1.5rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.15rem" }}>
              <div>
                <div style={{ fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.1em", color: "#6366f1", fontWeight: 700 }}>
                  Accountability Buddy 🤝
                </div>
                <input
                  value={buddyName}
                  onChange={(e) => setBuddyName(e.target.value)}
                  className="vouch-serif"
                  style={{
                    marginTop: "0.3rem",
                    background: "rgba(255, 255, 255, 0.9)",
                    border: "1px solid rgba(129, 140, 248, 0.35)",
                    color: "#312e81",
                    borderRadius: 11,
                    padding: "0.45rem 0.8rem",
                    fontSize: "1.05rem",
                    fontStyle: "italic",
                    fontWeight: 700,
                  }}
                />
              </div>
              <button
                type="button"
                onClick={borrowDare}
                className="vouch-btn-indigo"
                style={{
                  padding: "0.68rem 1.15rem",
                  borderRadius: 12,
                  border: "none",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                ⚡ Borrow a Dare from {buddyName}
              </button>
            </div>

            {activeDare ? (
              <div
                style={{
                  padding: "1.1rem 1.2rem",
                  borderRadius: 15,
                  background: activeDare.status === "completed" ? "rgba(238, 242, 255, 0.9)" : "rgba(255, 255, 255, 0.8)",
                  border: `1px solid ${activeDare.status === "completed" ? "rgba(99, 102, 241, 0.45)" : "rgba(139, 92, 246, 0.35)"}`,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "1rem",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: "#312e81" }}>
                    {activeDare.status === "completed" ? "✨ Completed: " : "🔥 Active Dare: "}
                    {activeDare.title}
                  </div>
                  <div className="vouch-serif" style={{ fontSize: "0.88rem", fontStyle: "italic", color: "#64748b", marginTop: 2 }}>
                    {activeDare.description}
                  </div>
                </div>
                {activeDare.status === "active" && (
                  <button
                    type="button"
                    onClick={completeDare}
                    className="vouch-btn-indigo"
                    style={{
                      padding: "0.52rem 1rem",
                      borderRadius: 10,
                      border: "none",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Mark Done ✓
                  </button>
                )}
              </div>
            ) : (
              <p className="vouch-serif" style={{ fontStyle: "italic", color: "#64748b", margin: 0, fontSize: "0.92rem" }}>
                No active dare yet — miss a day? Borrow a dare and keep the streak glowing ✨
              </p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}