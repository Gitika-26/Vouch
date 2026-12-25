"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { supabase } from "@/lib/supabase";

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

interface LoggedWorkout {
  id: string;
  dayName: string;
  weekId: string;
  sport: Sport;
  duration_minutes: number;
  details: { summary: string; sets_or_distance?: string };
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
  id: string;
  name: string;
  handle: string;
  buddy_id: string | null;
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
    color: "#7a0e24",
    bg: "rgba(122, 14, 36, 0.09)",
    border: "rgba(122, 14, 36, 0.25)",
    quirk: "picking up heavy things & putting down the stress",
  },
  running: {
    label: "Running",
    emoji: "🏃‍♀️",
    color: "#9e1b35",
    bg: "rgba(158, 27, 53, 0.09)",
    border: "rgba(158, 27, 53, 0.25)",
    quirk: "main character energy, one kilometer at a time",
  },
  cycling: {
    label: "Cycling",
    emoji: "🚴",
    color: "#5c0818",
    bg: "rgba(92, 8, 24, 0.09)",
    border: "rgba(92, 8, 24, 0.24)",
    quirk: "chasing wind & pretending hills are flat",
  },
  swimming: {
    label: "Swimming",
    emoji: "🏊‍♀️",
    color: "#8b1e3f",
    bg: "rgba(139, 30, 63, 0.09)",
    border: "rgba(139, 30, 63, 0.25)",
    quirk: "mermaid cardio hits different",
  },
};

const DAILY_QUIRKS = [
  "everything I want, wants me more — including that PR ✨",
  "romanticize the sweat — future you is already bragging 🍷",
  "zero guilt, pure momentum. even 20 minutes counts 🫧",
  "show up slightly tired, leave wildly proud 🌹",
  "tiny habits, big main-character plot twists ✨",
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
  // Supabase Auth state
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginName, setLoginName] = useState("");
  const [loginHandle, setLoginHandle] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Navigation, Weeks & Spark Buffer
  const [view, setView] = useState<View>("overview");
  const [weeks, setWeeks] = useState<WeekMeta[]>([]);
  const [selectedWeekId, setSelectedWeekId] = useState<string>("");
  const [isSparking, setIsSparking] = useState(false);
  const sparkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Voice / Input state
  const [mode, setMode] = useState<Mode>("log");
  const [text, setText] = useState("Aaj 45 minute gym, 3 sets bench press 60 kg");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");

  // Account data (from Supabase)
  const [routinesByWeek, setRoutinesByWeek] = useState<Record<string, RoutineDay[]>>({});
  const [logs, setLogs] = useState<LoggedWorkout[]>([]);
  const [pendingLog, setPendingLog] = useState<ParsedLog | null>(null);
  const [selectedLogDay, setSelectedLogDay] = useState<string>(() => {
    const idx = new Date().getDay();
    return DAYS[idx === 0 ? 6 : idx - 1];
  });
  const [activeDare, setActiveDare] = useState<Dare | null>(null);
  const [buddyName, setBuddyName] = useState("Aarav");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const dailyQuirk = useMemo(
    () => DAILY_QUIRKS[new Date().getDate() % DAILY_QUIRKS.length],
    []
  );

  function navigateWithSparks(action: () => void) {
    if (sparkTimerRef.current) clearTimeout(sparkTimerRef.current);
    setIsSparking(true);
    action();
    sparkTimerRef.current = setTimeout(() => {
      setIsSparking(false);
    }, 420);
  }

  useEffect(() => {
    return () => {
      if (sparkTimerRef.current) clearTimeout(sparkTimerRef.current);
    };
  }, []);

  // Load user's Supabase data
  async function loadUserData(profile: UserProfile) {
    const thisMonday = getWeekMonday(new Date());
    const lastMonday = new Date(thisMonday);
    lastMonday.setDate(thisMonday.getDate() - 7);
    const baseWeeks = [makeWeekMeta(thisMonday), makeWeekMeta(lastMonday)];

    const [routinesRes, logsRes, daresRes] = await Promise.all([
      supabase.from("routines").select("*").eq("user_id", profile.id),
      supabase
        .from("workout_logs")
        .select("*")
        .eq("user_id", profile.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("dares")
        .select("*")
        .eq("to_user_id", profile.id)
        .order("created_at", { ascending: false })
        .limit(1),
    ]);

    const routineMap: Record<string, RoutineDay[]> = {};
    const weekIdSet = new Set(baseWeeks.map((w) => w.id));

    (routinesRes.data || []).forEach((r) => {
      routineMap[r.week_id] = (r.days as RoutineDay[]) || [];
      weekIdSet.add(r.week_id);
    });

    const mappedLogs: LoggedWorkout[] = (logsRes.data || []).map((l) => {
      weekIdSet.add(l.week_id);
      return {
        id: l.id,
        dayName: l.day_name,
        weekId: l.week_id,
        sport: l.sport as Sport,
        duration_minutes: l.duration_minutes,
        details: { summary: l.summary, sets_or_distance: l.sets_or_distance || undefined },
        timestamp: new Date(l.created_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        vouched: Boolean(l.vouched),
      };
    });

    const allWeeks = Array.from(weekIdSet)
      .sort((a, b) => (a < b ? 1 : -1))
      .map((id) => makeWeekMeta(new Date(id + "T00:00:00")));

    setWeeks(allWeeks);
    setSelectedWeekId((prev) => prev || allWeeks[0].id);
    setRoutinesByWeek(routineMap);
    setLogs(mappedLogs);

    if (daresRes.data && daresRes.data.length > 0) {
      const d = daresRes.data[0];
      setActiveDare({
        id: d.id,
        title: d.title,
        description: d.description || "",
        fromBuddy: buddyName,
        status: d.status,
      });
    } else {
      setActiveDare(null);
    }
  }

  // Check existing Supabase session on mount
  useEffect(() => {
    async function initAuth() {
      const { data } = await supabase.auth.getSession();
      const authUser = data.session?.user;
      if (authUser) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", authUser.id)
          .single();

        if (profile) {
          setUser(profile);
          await loadUserData(profile);
        }
      }
      setAuthChecked(true);
    }
    initAuth();
  }, []);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);

    try {
      if (authMode === "signup") {
        const cleanName = loginName.trim();
        const cleanHandle =
          loginHandle.trim().replace(/^@/, "") ||
          cleanName.toLowerCase().replace(/[^a-z0-9]/g, "") +
            Math.floor(Math.random() * 100);

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpErr) throw signUpErr;
        if (!data.user) throw new Error("Check your email to confirm your account.");

        const newProfile: UserProfile = {
          id: data.user.id,
          name: cleanName || "Vouch Member",
          handle: cleanHandle,
          buddy_id: null,
        };

        const { error: profErr } = await supabase.from("profiles").insert(newProfile);
        if (profErr) throw profErr;

        setUser(newProfile);
        await loadUserData(newProfile);
      } else {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;

        const { data: profile, error: profErr } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", data.user.id)
          .single();

        if (profErr || !profile) {
          throw new Error("Profile not found for this account.");
        }

        setUser(profile);
        await loadUserData(profile);
      }
    
    const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpErr) throw signUpErr;
        if (!data.user) throw new Error("Check your email to confirm your account.");

        if (!data.session) {
          throw new Error("Account created! Check your email to confirm, then Sign In.");
        }
        
    } catch (err: any) {
      console.error("AUTH ERROR:", err);
      setAuthError(err?.message || JSON.stringify(err));
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setUser(null);
    setLogs([]);
    setRoutinesByWeek({});
    setActiveDare(null);
    setEmail("");
    setPassword("");
  }

  function addNewWeek() {
    const earliest = weeks.reduce((min, w) => (w.id < min ? w.id : min), weeks[0]?.id || "");
    const base = earliest ? new Date(earliest + "T00:00:00") : getWeekMonday(new Date());
    base.setDate(base.getDate() - 7);
    const meta = makeWeekMeta(base);
    navigateWithSparks(() => {
      if (!weeks.some((w) => w.id === meta.id)) {
        setWeeks((prev) => [...prev, meta].sort((a, b) => (a.id < b.id ? 1 : -1)));
      }
      setSelectedWeekId(meta.id);
    });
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
      if (mode === "routine" && user) {
        const days: RoutineDay[] = data.parsed?.days || [];
        const { error: upErr } = await supabase.from("routines").upsert(
          {
            user_id: user.id,
            week_id: selectedWeekId,
            days,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,week_id" }
        );
        if (upErr) throw upErr;

        setRoutinesByWeek((prev) => ({
          ...prev,
          [selectedWeekId]: days,
        }));
        navigateWithSparks(() => setView("routine"));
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

  async function confirmLog() {
    if (!pendingLog || !user) return;
    const { data, error: insErr } = await supabase
      .from("workout_logs")
      .insert({
        user_id: user.id,
        week_id: selectedWeekId,
        day_name: selectedLogDay,
        sport: pendingLog.sport,
        duration_minutes: pendingLog.duration_minutes,
        summary: pendingLog.details?.summary || "",
        sets_or_distance: pendingLog.details?.sets_or_distance || null,
        confidence: pendingLog.confidence ?? 0.95,
        vouched: false,
      })
      .select()
      .single();

    if (insErr) {
      setError(insErr.message);
      return;
    }

    const newEntry: LoggedWorkout = {
      id: data.id,
      dayName: data.day_name,
      weekId: data.week_id,
      sport: data.sport as Sport,
      duration_minutes: data.duration_minutes,
      details: { summary: data.summary, sets_or_distance: data.sets_or_distance || undefined },
      timestamp: new Date(data.created_at).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
      vouched: Boolean(data.vouched),
    };
    setLogs((prev) => [newEntry, ...prev]);
    setPendingLog(null);
  }

  async function toggleVouch(id: string) {
    const target = logs.find((l) => l.id === id);
    if (!target) return;
    const nextVal = !target.vouched;
    setLogs((prev) => prev.map((l) => (l.id === id ? { ...l, vouched: nextVal } : l)));
    await supabase.from("workout_logs").update({ vouched: nextVal }).eq("id", id);
  }

  async function deleteLog(id: string) {
    setLogs((prev) => prev.filter((l) => l.id !== id));
    await supabase.from("workout_logs").delete().eq("id", id);
  }

  async function borrowDare() {
    if (!user) return;
    const pick = DARE_POOL[Math.floor(Math.random() * DARE_POOL.length)];
    const { data, error: dareErr } = await supabase
      .from("dares")
      .insert({
        from_user_id: user.id,
        to_user_id: user.id,
        title: pick.title,
        description: pick.description,
        status: "active",
      })
      .select()
      .single();

    if (dareErr) {
      setError(dareErr.message);
      return;
    }

    setActiveDare({
      id: data.id,
      title: data.title,
      description: data.description || "",
      fromBuddy: buddyName,
      status: "active",
    });
  }

  async function completeDare() {
    if (!activeDare) return;
    setActiveDare({ ...activeDare, status: "completed" });
    await supabase.from("dares").update({ status: "completed" }).eq("id", activeDare.id);
  }

  if (!authChecked) return null;

  const globalStyles = (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,500;0,600;0,700;1,500;1,600;1,700&display=swap');
      .vouch-serif { font-family: 'Playfair Display', Georgia, serif; }
      .vouch-glass {
        background: rgba(255, 253, 249, 0.78);
        backdrop-filter: blur(20px);
        -webkit-backdrop-filter: blur(20px);
        border: 1px solid rgba(122, 14, 36, 0.14);
        box-shadow: 0 14px 40px -14px rgba(122, 14, 36, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.9);
      }
      .vouch-glow-bg {
        background-color: #fffdf7;
        background-image:
          radial-gradient(at 12% 14%, rgba(122, 14, 36, 0.22) 0px, transparent 50%),
          radial-gradient(at 88% 12%, rgba(158, 27, 53, 0.18) 0px, transparent 48%),
          radial-gradient(at 78% 84%, rgba(92, 8, 24, 0.14) 0px, transparent 50%),
          radial-gradient(at 18% 88%, rgba(190, 62, 88, 0.16) 0px, transparent 48%);
      }
      .vouch-btn-wine {
        background: linear-gradient(135deg, #7a0e24 0%, #a01d37 100%);
        color: #fffdf7;
        box-shadow: 0 10px 24px -6px rgba(122, 14, 36, 0.42);
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }
      .vouch-btn-wine:hover {
        transform: translateY(-1px);
        box-shadow: 0 14px 28px -6px rgba(122, 14, 36, 0.54);
      }
      @keyframes sparkPulse {
        0% { opacity: 0; transform: scale(0.35); }
        45% { opacity: 1; transform: scale(1.25); }
        100% { opacity: 0; transform: scale(0.6); }
      }
      @keyframes auraFade {
        0% { opacity: 0; }
        35% { opacity: 1; }
        100% { opacity: 0; }
      }
      @keyframes contentFadeIn {
        0% { opacity: 0.45; transform: translateY(6px); filter: blur(2px); }
        100% { opacity: 1; transform: translateY(0); filter: blur(0); }
      }
      .vouch-spark-overlay {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: radial-gradient(circle at center, rgba(122, 14, 36, 0.14) 0%, rgba(255, 253, 247, 0.65) 55%, rgba(255, 253, 247, 0) 100%);
        backdrop-filter: blur(4px);
        pointer-events: none;
        z-index: 30;
        animation: auraFade 0.44s ease-out forwards;
      }
      .vouch-spark-dot {
        position: absolute;
        border-radius: 999px;
        background: radial-gradient(circle, #fffdf7 0%, #c84b67 45%, #7a0e24 100%);
        box-shadow: 0 0 18px 6px rgba(122, 14, 36, 0.45);
        animation: sparkPulse 0.44s ease-in-out forwards;
      }
      .vouch-content-enter {
        animation: contentFadeIn 0.36s ease-out;
      }
    `}</style>
  );

  // --- LOGIN / SIGNUP SCREEN ---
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
          color: "#3d0814",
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
            background: "radial-gradient(circle at 50% 0%, rgba(122, 14, 36, 0.08), rgba(255, 253, 249, 0.88))",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.65rem" }}>
            <span
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: "linear-gradient(135deg, #7a0e24, #9e1b35)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                fontSize: "1.35rem",
                color: "#fffdf7",
                boxShadow: "0 10px 25px -5px rgba(122, 14, 36, 0.45)",
              }}
            >
              V
            </span>
            <h1 className="vouch-serif" style={{ fontSize: "2.2rem", fontStyle: "italic", fontWeight: 700, margin: 0, color: "#5c0818" }}>
              Vouch.
            </h1>
          </div>

          <p className="vouch-serif" style={{ fontStyle: "italic", color: "#7a0e24", fontSize: "1.02rem", margin: "0 0 1.4rem" }}>
            &ldquo;{dailyQuirk}&rdquo;
          </p>

          <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.25rem" }}>
            {(["signin", "signup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setAuthMode(m);
                  setAuthError("");
                }}
                style={{
                  flex: 1,
                  padding: "0.55rem",
                  borderRadius: 10,
                  border: "1px solid rgba(122, 14, 36, 0.22)",
                  background: authMode === m ? "rgba(122, 14, 36, 0.12)" : "transparent",
                  color: "#5c0818",
                  fontWeight: authMode === m ? 700 : 500,
                  fontSize: "0.85rem",
                  cursor: "pointer",
                }}
              >
                {m === "signin" ? "Sign In" : "Create Account"}
              </button>
            ))}
          </div>

          <form onSubmit={handleAuthSubmit} style={{ display: "grid", gap: "0.9rem" }}>
            {authMode === "signup" && (
              <>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "#5c0818", marginBottom: "0.35rem" }}>
                    Your Name ✨
                  </label>
                  <input
                    required
                    value={loginName}
                    onChange={(e) => setLoginName(e.target.value)}
                    placeholder="e.g. Gitika"
                    style={{
                      width: "100%",
                      padding: "0.8rem 1rem",
                      borderRadius: 14,
                      border: "1px solid rgba(122, 14, 36, 0.28)",
                      background: "rgba(255, 253, 249, 0.92)",
                      color: "#3d0814",
                      fontSize: "0.95rem",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "#5c0818", marginBottom: "0.35rem" }}>
                    Username / Handle
                  </label>
                  <input
                    value={loginHandle}
                    onChange={(e) => setLoginHandle(e.target.value)}
                    placeholder="e.g. gitika26"
                    style={{
                      width: "100%",
                      padding: "0.8rem 1rem",
                      borderRadius: 14,
                      border: "1px solid rgba(122, 14, 36, 0.28)",
                      background: "rgba(255, 253, 249, 0.92)",
                      color: "#3d0814",
                      fontSize: "0.95rem",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  />
                </div>
              </>
            )}

            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "#5c0818", marginBottom: "0.35rem" }}>
                Email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                style={{
                  width: "100%",
                  padding: "0.8rem 1rem",
                  borderRadius: 14,
                  border: "1px solid rgba(122, 14, 36, 0.28)",
                  background: "rgba(255, 253, 249, 0.92)",
                  color: "#3d0814",
                  fontSize: "0.95rem",
                  boxSizing: "border-box",
                  outline: "none",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "#5c0818", marginBottom: "0.35rem" }}>
                Password
              </label>
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{
                  width: "100%",
                  padding: "0.8rem 1rem",
                  borderRadius: 14,
                  border: "1px solid rgba(122, 14, 36, 0.28)",
                  background: "rgba(255, 253, 249, 0.92)",
                  color: "#3d0814",
                  fontSize: "0.95rem",
                  boxSizing: "border-box",
                  outline: "none",
                }}
              />
            </div>

            {authError && (
              <div style={{ fontSize: "0.84rem", color: "#be123c" }}>
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="vouch-btn-wine"
              style={{
                marginTop: "0.35rem",
                width: "100%",
                padding: "0.92rem",
                borderRadius: 14,
                border: "none",
                fontWeight: 700,
                fontSize: "0.98rem",
                cursor: "pointer",
              }}
            >
              {authLoading
                ? "Please wait..."
                : authMode === "signin"
                ? "Step Into Your Era →"
                : "Create Account & Enter →"}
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
    { id: "sports", label: "Sport Streaks", emoji: "🌹" },
    { id: "buddy", label: "Buddy & Dares", emoji: "🤝" },
  ];

  const SPARK_POSITIONS = [
    { top: "48%", left: "50%", size: 22, delay: "0ms" },
    { top: "38%", left: "42%", size: 12, delay: "40ms" },
    { top: "40%", left: "58%", size: 14, delay: "70ms" },
    { top: "58%", left: "44%", size: 10, delay: "90ms" },
    { top: "56%", left: "57%", size: 11, delay: "30ms" },
    { top: "32%", left: "51%", size: 9, delay: "110ms" },
  ];

  return (
    <div
      className="vouch-glow-bg"
      style={{
        minHeight: "100vh",
        display: "flex",
        color: "#3d0814",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {globalStyles}

      {/* LEFT SIDEBAR */}
      <aside
        style={{
          width: 268,
          flexShrink: 0,
          background: "rgba(255, 253, 249, 0.72)",
          backdropFilter: "blur(24px)",
          borderRight: "1px solid rgba(122, 14, 36, 0.14)",
          padding: "1.6rem 1.05rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", padding: "0 0.45rem" }}>
          <span
            style={{
              width: 36,
              height: 36,
              borderRadius: 11,
              background: "linear-gradient(135deg, #7a0e24, #9e1b35)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              color: "#fffdf7",
              boxShadow: "0 6px 18px -4px rgba(122, 14, 36, 0.42)",
            }}
          >
            V
          </span>
          <div>
            <div className="vouch-serif" style={{ fontWeight: 700, fontStyle: "italic", fontSize: "1.4rem", lineHeight: 1.05, color: "#5c0818" }}>
              Vouch.
            </div>
            <div style={{ fontSize: "0.72rem", color: "#9e1b35", fontWeight: 500 }}>@{user.handle}</div>
          </div>
        </div>

        <nav style={{ display: "grid", gap: "0.3rem" }}>
          <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#9e1b35", padding: "0 0.65rem 0.35rem" }}>
            Spaces
          </div>
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (view === item.id) return;
                  navigateWithSparks(() => {
                    setView(item.id);
                    if (item.id === "routine") switchMode("routine");
                    if (item.id === "log") switchMode("log");
                  });
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.65rem",
                  width: "100%",
                  padding: "0.68rem 0.85rem",
                  borderRadius: 12,
                  border: active ? "1px solid rgba(122, 14, 36, 0.28)" : "1px solid transparent",
                  cursor: "pointer",
                  textAlign: "left",
                  fontSize: "0.9rem",
                  fontWeight: active ? 700 : 500,
                  background: active
                    ? "linear-gradient(135deg, rgba(122,14,36,0.12), rgba(158,27,53,0.08))"
                    : "transparent",
                  color: active ? "#7a0e24" : "#5c4046",
                  boxShadow: active ? "0 4px 14px -4px rgba(122, 14, 36, 0.16)" : "none",
                }}
              >
                <span>{item.emoji}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div style={{ flex: 1, overflowY: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 0.65rem 0.45rem" }}>
            <span style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#9e1b35" }}>
              Your Weeks
            </span>
            <button
              type="button"
              onClick={addNewWeek}
              style={{
                background: "rgba(122, 14, 36, 0.08)",
                border: "1px solid rgba(122, 14, 36, 0.22)",
                color: "#7a0e24",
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
                  onClick={() => {
                    if (w.id === selectedWeekId) return;
                    navigateWithSparks(() => setSelectedWeekId(w.id));
                  }}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.6rem 0.8rem",
                    borderRadius: 11,
                    border: `1px solid ${active ? "rgba(122, 14, 36, 0.34)" : "transparent"}`,
                    background: active ? "rgba(255, 253, 249, 0.92)" : "transparent",
                    color: active ? "#7a0e24" : "#6e5258",
                    fontSize: "0.82rem",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                    boxShadow: active ? "0 4px 12px -4px rgba(122, 14, 36, 0.16)" : "none",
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
                        background: "rgba(122, 14, 36, 0.12)",
                        color: "#7a0e24",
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

        <div
          style={{
            borderTop: "1px solid rgba(122, 14, 36, 0.15)",
            paddingTop: "0.95rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#5c0818" }}>{user.name}</div>
            <div className="vouch-serif" style={{ fontSize: "0.78rem", fontStyle: "italic", color: "#9e1b35" }}>
              🔥 {overallDaysLogged} glowing days
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              background: "rgba(255, 253, 249, 0.85)",
              border: "1px solid rgba(122, 14, 36, 0.25)",
              color: "#7a0e24",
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

      {/* MAIN CONTENT WITH SPARK BUFFER */}
      <main
        style={{
          position: "relative",
          flex: 1,
          padding: "2.25rem 2.5rem 4rem",
          maxWidth: 900,
          width: "100%",
          overflow: "hidden",
        }}
      >
        {isSparking && (
          <div className="vouch-spark-overlay" aria-hidden="true">
            {SPARK_POSITIONS.map((s, idx) => (
              <span
                key={idx}
                className="vouch-spark-dot"
                style={{
                  top: s.top,
                  left: s.left,
                  width: s.size,
                  height: s.size,
                  animationDelay: s.delay,
                }}
              />
            ))}
          </div>
        )}

        <div key={`${view}_${selectedWeekId}`} className="vouch-content-enter">
          <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "1.75rem", flexWrap: "wrap", gap: "1rem" }}>
            <div>
              <div style={{ fontSize: "0.76rem", color: "#9e1b35", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                Week of {activeWeekLabel}
              </div>
              <h1 className="vouch-serif" style={{ fontSize: "2.2rem", fontStyle: "italic", fontWeight: 700, margin: "0.15rem 0 0", color: "#5c0818" }}>
                {NAV_ITEMS.find((n) => n.id === view)?.label}
              </h1>
              <p className="vouch-serif" style={{ fontStyle: "italic", color: "#7a4a54", fontSize: "0.96rem", margin: "0.25rem 0 0" }}>
                {dailyQuirk}
              </p>
            </div>
            <div style={{ display: "flex", gap: "0.75rem" }}>
              <div className="vouch-glass" style={{ borderRadius: 16, padding: "0.65rem 1.15rem", textAlign: "center" }}>
                <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#7a0e24" }}>{formatDuration(totalWeekMinutes)}</div>
                <div style={{ fontSize: "0.68rem", color: "#7a4a54", textTransform: "uppercase", fontWeight: 600 }}>This Week</div>
              </div>
              <div className="vouch-glass" style={{ borderRadius: 16, padding: "0.65rem 1.15rem", textAlign: "center" }}>
                <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#9e1b35" }}>{weekLogs.length}</div>
                <div style={{ fontSize: "0.68rem", color: "#7a4a54", textTransform: "uppercase", fontWeight: 600 }}>Sessions</div>
              </div>
            </div>
          </header>

          {(view === "overview" || view === "sports") && (
            <section style={{ marginBottom: "1.85rem" }}>
              <h2 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "0 0 0.85rem", color: "#5c0818", letterSpacing: "0.02em" }}>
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
                        <span style={{ fontWeight: 700, fontSize: "1rem", color: "#5c0818" }}>
                          {meta.emoji} {meta.label}
                        </span>
                        <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "0.22rem 0.6rem", borderRadius: 999, background: meta.bg, color: meta.color }}>
                          🔥 {st.weekStreak}w
                        </span>
                      </div>
                      <div className="vouch-serif" style={{ fontSize: "0.78rem", fontStyle: "italic", color: "#9e1b35", marginBottom: "0.85rem" }}>
                        {meta.quirk}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                        <div>
                          <div style={{ fontSize: "0.68rem", color: "#7a4a54", fontWeight: 600 }}>THIS WEEK</div>
                          <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "#3d0814" }}>
                            {st.weekDays}d · {formatDuration(st.weekMinutes)}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: "0.68rem", color: "#7a4a54", fontWeight: 600 }}>ALL TIME</div>
                          <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "#7a0e24" }}>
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

          {(view === "log" || view === "routine") && (
            <section className="vouch-glass" style={{ borderRadius: 22, padding: "1.4rem", marginBottom: "1.5rem" }}>
              <form onSubmit={handleTextSubmit}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.65rem", flexWrap: "wrap", gap: "0.5rem" }}>
                  <label className="vouch-serif" style={{ fontSize: "1.08rem", fontStyle: "italic", fontWeight: 600, color: "#5c0818" }}>
                    {mode === "routine"
                      ? `Manifest your routine for ${activeWeekLabel} ✨`
                      : `Tell me how you moved today (English / Hinglish) 🎙️`}
                  </label>
                  {mode === "log" && (
                    <select
                      value={selectedLogDay}
                      onChange={(e) => setSelectedLogDay(e.target.value)}
                      style={{
                        background: "rgba(255, 253, 249, 0.92)",
                        border: "1px solid rgba(122, 14, 36, 0.28)",
                        color: "#5c0818",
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
                    border: "1px solid rgba(122, 14, 36, 0.25)",
                    background: "rgba(255, 253, 249, 0.92)",
                    color: "#3d0814",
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
                    className={recording ? "" : "vouch-btn-wine"}
                    style={{
                      flex: "1 1 170px",
                      padding: "0.8rem 1.25rem",
                      borderRadius: 13,
                      border: "none",
                      cursor: "pointer",
                      fontWeight: 700,
                      background: recording ? "linear-gradient(135deg, #be123c, #881337)" : undefined,
                      color: "#fffdf7",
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
                      border: "1px solid rgba(122, 14, 36, 0.28)",
                      cursor: "pointer",
                      fontWeight: 700,
                      background: "rgba(255, 253, 249, 0.95)",
                      color: "#7a0e24",
                    }}
                  >
                    {loading ? "Working magic..." : "Run from Text →"}
                  </button>
                </div>
              </form>

              {transcript && (
                <div style={{ marginTop: "0.9rem", padding: "0.65rem 0.9rem", borderRadius: 11, background: "rgba(122, 14, 36, 0.07)", fontSize: "0.86rem", color: "#5c0818" }}>
                  <strong>Heard:</strong> <em className="vouch-serif">&ldquo;{transcript}&rdquo;</em>
                </div>
              )}
              {error && (
                <div style={{ marginTop: "0.9rem", fontSize: "0.86rem", color: "#be123c" }}>
                  <strong>Oops:</strong> {error}
                </div>
              )}
            </section>
          )}

          {mode === "log" && pendingLog && (
            <section
              className="vouch-glass"
              style={{
                marginBottom: "1.5rem",
                padding: "1.3rem",
                borderRadius: 18,
                border: "1px solid rgba(122, 14, 36, 0.4)",
              }}
            >
              <div className="vouch-serif" style={{ fontWeight: 700, fontStyle: "italic", color: "#7a0e24", fontSize: "1.08rem", marginBottom: "0.55rem" }}>
                Look at you go! Confirm for {selectedLogDay} ✨
              </div>
              <div style={{ fontSize: "0.96rem", marginBottom: "0.95rem", color: "#3d0814" }}>
                {SPORT_META[pendingLog.sport]?.emoji} <strong>{SPORT_META[pendingLog.sport]?.label}</strong> ·{" "}
                {pendingLog.duration_minutes} mins — {pendingLog.details?.summary}
              </div>
              <button
                type="button"
                onClick={confirmLog}
                className="vouch-btn-wine"
                style={{ width: "100%", padding: "0.8rem", borderRadius: 12, border: "none", fontWeight: 700, cursor: "pointer" }}
              >
                Lock It In &amp; Save Log 🍷
              </button>
            </section>
          )}

          {(view === "routine" || view === "overview") && (
            <section style={{ marginBottom: "1.85rem" }}>
              <h2 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "0 0 0.8rem", color: "#5c0818" }}>
                Weekly Routine · {activeWeekLabel}
              </h2>
              {!currentRoutine || currentRoutine.length === 0 ? (
                <div className="vouch-glass" style={{ padding: "1.2rem", borderRadius: 16, color: "#7a4a54", fontSize: "0.9rem" }}>
                  <span className="vouch-serif" style={{ fontStyle: "italic", color: "#7a0e24" }}>A blank canvas!</span>{" "}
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
                          border: logged ? "1px solid rgba(122, 14, 36, 0.42)" : "1px solid rgba(122, 14, 36, 0.14)",
                          background: logged ? "rgba(122, 14, 36, 0.06)" : undefined,
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 700, color: "#5c0818" }}>{item.day}</span>{" "}
                          <span className="vouch-serif" style={{ color: "#7a4a54", fontStyle: "italic", fontSize: "0.9rem" }}>
                            — {item.is_rest_day ? "Rest & glow up" : item.session_name}
                          </span>
                        </div>
                        <span style={{ fontSize: "0.78rem", fontWeight: 700, color: meta ? meta.color : "#9e1b35" }}>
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

          {(view === "overview" || view === "log") && weekLogs.length > 0 && (
            <section style={{ marginBottom: "1.85rem" }}>
              <h2 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "0 0 0.8rem", color: "#5c0818" }}>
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
                        <div style={{ fontWeight: 700, fontSize: "0.94rem", color: "#5c0818" }}>
                          {meta?.emoji} {meta?.label} · {log.duration_minutes}m{" "}
                          <span style={{ fontWeight: 500, color: "#9e1b35" }}>({log.dayName})</span>
                        </div>
                        <div className="vouch-serif" style={{ fontSize: "0.84rem", fontStyle: "italic", color: "#7a4a54" }}>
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
                            border: `1px solid ${log.vouched ? "rgba(122, 14, 36, 0.48)" : "rgba(122, 14, 36, 0.22)"}`,
                            background: log.vouched ? "rgba(122, 14, 36, 0.12)" : "rgba(255,253,249,0.85)",
                            color: log.vouched ? "#7a0e24" : "#5c4046",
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
                            border: "1px solid rgba(190, 18, 60, 0.28)",
                            background: "rgba(255, 241, 242, 0.9)",
                            color: "#be123c",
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

          {view === "buddy" && (
            <section className="vouch-glass" style={{ borderRadius: 22, padding: "1.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.15rem" }}>
                <div>
                  <div style={{ fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.1em", color: "#9e1b35", fontWeight: 700 }}>
                    Accountability Buddy 🤝
                  </div>
                  <input
                    value={buddyName}
                    onChange={(e) => setBuddyName(e.target.value)}
                    className="vouch-serif"
                    style={{
                      marginTop: "0.3rem",
                      background: "rgba(255, 253, 249, 0.95)",
                      border: "1px solid rgba(122, 14, 36, 0.28)",
                      color: "#5c0818",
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
                  className="vouch-btn-wine"
                  style={{ padding: "0.68rem 1.15rem", borderRadius: 12, border: "none", fontWeight: 700, cursor: "pointer" }}
                >
                  ⚡ Borrow a Dare from {buddyName}
                </button>
              </div>

              {activeDare ? (
                <div
                  style={{
                    padding: "1.1rem 1.2rem",
                    borderRadius: 15,
                    background: activeDare.status === "completed" ? "rgba(122, 14, 36, 0.08)" : "rgba(255, 253, 249, 0.9)",
                    border: `1px solid ${activeDare.status === "completed" ? "rgba(122, 14, 36, 0.38)" : "rgba(158, 27, 53, 0.28)"}`,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "1rem",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: "#5c0818" }}>
                      {activeDare.status === "completed" ? "✨ Completed: " : "🔥 Active Dare: "}
                      {activeDare.title}
                    </div>
                    <div className="vouch-serif" style={{ fontSize: "0.88rem", fontStyle: "italic", color: "#7a4a54", marginTop: 2 }}>
                      {activeDare.description}
                    </div>
                  </div>
                  {activeDare.status === "active" && (
                    <button
                      type="button"
                      onClick={completeDare}
                      className="vouch-btn-wine"
                      style={{ padding: "0.52rem 1rem", borderRadius: 10, border: "none", fontWeight: 700, cursor: "pointer" }}
                    >
                      Mark Done ✓
                    </button>
                  )}
                </div>
              ) : (
                <p className="vouch-serif" style={{ fontStyle: "italic", color: "#7a4a54", margin: 0, fontSize: "0.92rem" }}>
                  No active dare yet — miss a day? Borrow a dare and keep the streak glowing ✨
                </p>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}