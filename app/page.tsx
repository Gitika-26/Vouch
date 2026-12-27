"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { LANGUAGES } from "@/lib/languages";
import ScanCard from "./components/ScanCard";
import DareProof from "./components/DareProof";
import DictateButton from "./components/DictateButton";

type Mode = "routine" | "log";
type View = "overview" | "routine" | "log" | "sports" | "buddy" | "journal";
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
  vouchedBy?: string;
}

interface Dare {
  id: string;
  title: string;
  description: string;
  fromBuddy: string;
  status: "active" | "completed";
  proof?: string;
  proofScore?: number | null;
}

interface Note {
  id: string;
  text: string;
  createdAt: string;
}

interface WeekMeta {
  id: string;
  label: string;
}

interface UserProfile {
  name: string;
  handle: string;
  token: string;
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SPORTS: Sport[] = ["gym", "running", "cycling", "swimming"];

const INDIAN_LANGUAGES = [
  { code: "unknown", label: "Auto-Detect", native: "Any Indian Lang" },
  ...LANGUAGES,
];

const SPORT_META: Record<
  Sport,
  { label: string; emoji: string; color: string; bg: string; border: string; quirk: string }
> = {
  gym: {
    label: "Gym",
    emoji: "🏋️‍♀️",
    color: "#6E1308",
    bg: "#F9EFED",
    border: "#E3C5C0",
    quirk: "Picking up heavy things & putting down the stress",
  },
  running: {
    label: "Running",
    emoji: "🏃‍♀️",
    color: "#80180D",
    bg: "#FAF0EE",
    border: "#E6C7C2",
    quirk: "Main character energy, one kilometer at a time",
  },
  cycling: {
    label: "Cycling",
    emoji: "🚴",
    color: "#4A0904",
    bg: "#F7ECEA",
    border: "#DFBEBA",
    quirk: "Chasing wind & pretending hills are flat",
  },
  swimming: {
    label: "Swimming",
    emoji: "🏊‍♀️",
    color: "#6E1308",
    bg: "#F9EFED",
    border: "#E3C5C0",
    quirk: "Cardio hits different in the lane",
  },
};

const DAILY_QUIRKS = [
  "Everything I want, wants me more — including that PR.",
  "Romanticize the sweat — future you is already bragging.",
  "Zero guilt, pure momentum. Even 20 minutes counts.",
  "Show up slightly tired, leave wildly proud.",
  "Tiny habits, big main-character plot twists.",
];

function getWeekMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Older builds saved week ids a day or two early in India (UTC conversion).
function fixWeekId(id: string): string {
  const d = new Date(id + "T00:00:00");
  const shift = d.getDay() === 0 ? 1 : d.getDay() === 6 ? 2 : 0;
  d.setDate(d.getDate() + shift);
  return localDate(d);
}

// Saved weeks plus the current ones, so a new week appears every Monday.
function mergeWeeks(saved: WeekMeta[]): WeekMeta[] {
  const byId = new Map<string, WeekMeta>();
  for (const w of [...saved, ...getDefaultWeeks()]) {
    const meta = makeWeekMeta(new Date(fixWeekId(w.id) + "T00:00:00"));
    byId.set(meta.id, meta);
  }
  return [...byId.values()].sort((a, b) => (a.id < b.id ? 1 : -1));
}

function makeWeekMeta(monday: Date): WeekMeta {
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = (dt: Date) =>
    dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return {
    id: localDate(monday),
    label: `${fmt(monday)} – ${fmt(sunday)}`,
  };
}

function formatDuration(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function getDefaultWeeks(): WeekMeta[] {
  const thisMonday = getWeekMonday(new Date());
  const lastMonday = new Date(thisMonday);
  lastMonday.setDate(thisMonday.getDate() - 7);
  return [makeWeekMeta(thisMonday), makeWeekMeta(lastMonday)];
}

export default function Home() {
  // Handle + PIN Auth state
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [loginName, setLoginName] = useState("");
  const [loginHandle, setLoginHandle] = useState("");
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Navigation, Weeks & Spark Buffer
  const [view, setView] = useState<View>("overview");
  const [weeks, setWeeks] = useState<WeekMeta[]>([]);
  const [selectedWeekId, setSelectedWeekId] = useState<string>("");
  const [isSparking, setIsSparking] = useState(false);
  const sparkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Voice / Sarvam 4-Model Pipeline State
  const [mode, setMode] = useState<Mode>("log");
  const [language, setLanguage] = useState<string>("unknown");
  const [detectedLang, setDetectedLang] = useState<string>("");
  const [text, setText] = useState("Aaj 45 minute gym, 3 sets bench press 60 kg");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [englishTranslation, setEnglishTranslation] = useState("");
  const [coachTip, setCoachTip] = useState("");
  const [coachAudio, setCoachAudio] = useState<string | null>(null);
  const [playingAudio, setPlayingAudio] = useState(false);
  const [error, setError] = useState("");

  // Account data (synced with Upstash Redis via /api/sync)
  const [routinesByWeek, setRoutinesByWeek] = useState<Record<string, RoutineDay[]>>({});
  const [logs, setLogs] = useState<LoggedWorkout[]>([]);
  const [pendingLog, setPendingLog] = useState<ParsedLog | null>(null);
  const [selectedLogDay, setSelectedLogDay] = useState<string>(() => {
    const idx = new Date().getDay();
    return DAYS[idx === 0 ? 6 : idx - 1];
  });
  const [activeDare, setActiveDare] = useState<Dare | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [buddyDare, setBuddyDare] = useState<Dare | null>(null);
  const [buddyName, setBuddyName] = useState("Aarav");
  const [buddyHandle, setBuddyHandle] = useState("");
  const [buddyProfile, setBuddyProfile] = useState<{ name: string; handle: string } | null>(null);
  const [buddyLogs, setBuddyLogs] = useState<LoggedWorkout[]>([]);
  const [buddyStatus, setBuddyStatus] = useState("");
  const [customDareTitle, setCustomDareTitle] = useState("");
  const [weeklyGoalOverride, setWeeklyGoalOverride] = useState<number | null>(null);
  const [editingDay, setEditingDay] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<RoutineDay | null>(null);
  const [recapCopied, setRecapCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const dailyQuirk = useMemo(
    () => DAILY_QUIRKS[new Date().getDate() % DAILY_QUIRKS.length],
    []
  );

  function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return { ...extra, Authorization: `Bearer ${user?.token}` };
  }

  function navigateWithSparks(action: () => void) {
    if (sparkTimerRef.current) clearTimeout(sparkTimerRef.current);
    setIsSparking(true);
    action();
    sparkTimerRef.current = setTimeout(() => {
      setIsSparking(false);
    }, 360);
  }

  useEffect(() => {
    return () => {
      if (sparkTimerRef.current) clearTimeout(sparkTimerRef.current);
    };
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("vouch_current_user");
      const profile = saved ? JSON.parse(saved) : null;
      if (profile?.token) setUser(profile); // older sessions have no token: sign in again
    } catch {
      // ignore
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function fetchData() {
      try {
        const res = await fetch("/api/sync", { headers: authHeaders() });
        if (res.status === 401) return handleLogout();
        if (!res.ok) throw new Error();
        const json = await res.json();
        if (cancelled) return;

        const saved = json?.data;
        const loadedWeeks = mergeWeeks(saved?.weeks || []);
        setWeeks(loadedWeeks);
        setSelectedWeekId(loadedWeeks[0].id);
        setRoutinesByWeek(
          Object.fromEntries(
            Object.entries((saved?.routinesByWeek || {}) as Record<string, RoutineDay[]>).map(
              ([id, days]) => [fixWeekId(id), days]
            )
          )
        );
        setLogs((saved?.logs || []).map((l: LoggedWorkout) => ({ ...l, weekId: fixWeekId(l.weekId) })));
        setActiveDare(json.activeDare || null);
        setNotes(saved?.notes || []);
        setBuddyName(saved?.buddyName || "Aarav");
        setBuddyHandle(saved?.buddyHandle || "");
        // Only autosave after a successful load, so a failed load can't wipe cloud data.
        setHydrated(true);
      } catch {
        if (!cancelled) setError("Couldn't load your data. Refresh to try again.");
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Pick up vouches and dares that buddies send while the app is open.
  useEffect(() => {
    if (!user || !hydrated) return;
    const refresh = async () => {
      try {
        const res = await fetch("/api/sync", { headers: authHeaders() });
        if (res.status === 401) return handleLogout();
        if (!res.ok) return;
        const json = await res.json();
        const vouched = new Map<string, string>(
          (json.logs || []).filter((l: LoggedWorkout) => l.vouched).map((l: LoggedWorkout) => [l.id, l.vouchedBy])
        );
        setLogs((prev) =>
          prev.some((l) => vouched.has(l.id) && !l.vouched)
            ? prev.map((l) => (vouched.has(l.id) ? { ...l, vouched: true, vouchedBy: vouched.get(l.id) } : l))
            : prev
        );
        setActiveDare(json.activeDare || null);
      } catch {
        // offline: try again on the next tick
      }
    };
    const timer = setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [user, hydrated]);

  useEffect(() => {
    if (!user || !hydrated) return;
    const timer = setTimeout(() => {
      fetch("/api/sync", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          data: { weeks, routinesByWeek, logs, notes, buddyName, buddyHandle },
        }),
      }).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [user, hydrated, weeks, routinesByWeek, logs, notes, buddyName, buddyHandle]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);

    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: authMode,
          name: loginName,
          handle: loginHandle,
          pin,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Authentication failed");

      const profile: UserProfile = json.user;
      localStorage.setItem("vouch_current_user", JSON.stringify(profile));
      setHydrated(false);
      setUser(profile);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem("vouch_current_user");
    setUser(null);
    setHydrated(false);
    setLogs([]);
    setRoutinesByWeek({});
    setActiveDare(null);
    setNotes([]);
    setBuddyDare(null);
    setBuddyProfile(null);
    setBuddyLogs([]);
    setBuddyStatus("");
    setPin("");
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

  const plannedRoutineDays = useMemo(() => {
    if (!currentRoutine || currentRoutine.length === 0) return 4;
    const active = currentRoutine.filter((d) => !d.is_rest_day).length;
    return active > 0 ? active : 4;
  }, [currentRoutine]);

  const weeklyGoal = weeklyGoalOverride ?? plannedRoutineDays;
  const completedGoalDays = useMemo(
    () => new Set(weekLogs.map((l) => l.dayName)).size,
    [weekLogs]
  );
  const progressPct = Math.min(100, Math.round((completedGoalDays / Math.max(1, weeklyGoal)) * 100));

  const vouchedCount = useMemo(
    () => weekLogs.filter((l) => l.vouched).length,
    [weekLogs]
  );

  const topSportStat = useMemo(() => {
    const played = sportStats.filter((s) => s.weekMinutes > 0);
    if (played.length === 0) return null;
    return played.reduce((best, curr) =>
      curr.weekMinutes > best.weekMinutes ? curr : best
    );
  }, [sportStats]);

  const bestStreak = useMemo(
    () => Math.max(0, ...sportStats.map((s) => s.weekStreak)),
    [sportStats]
  );

  function copyRecapText() {
    const topLabel = topSportStat
      ? `${SPORT_META[topSportStat.sport].emoji} ${SPORT_META[topSportStat.sport].label} (${formatDuration(topSportStat.weekMinutes)})`
      : "Just getting started";
    const summary = [
      `VOUCH Weekly Recap — ${activeWeekLabel}`,
      `Total Time: ${formatDuration(totalWeekMinutes)}`,
      `Sessions: ${weekLogs.length} · Goal: ${progressPct}% (${completedGoalDays}/${weeklyGoal}d)`,
      `Top Sport: ${topLabel}`,
      `Best Streak: ${bestStreak}w · Vouched: ${vouchedCount}`,
      `"${dailyQuirk}"`,
    ].join("\n");

    navigator.clipboard?.writeText(summary).then(() => {
      setRecapCopied(true);
      setTimeout(() => setRecapCopied(false), 2000);
    });
  }

  function playCoachAudio(base64Wav: string) {
    try {
      const audio = new Audio(`data:audio/wav;base64,${base64Wav}`);
      setPlayingAudio(true);
      audio.onended = () => setPlayingAudio(false);
      audio.onerror = () => setPlayingAudio(false);
      audio.play().catch(() => setPlayingAudio(false));
    } catch {
      setPlayingAudio(false);
    }
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setTranscript("");
    setEnglishTranslation("");
    setCoachTip("");
    setCoachAudio(null);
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
    setEnglishTranslation("");
    setCoachTip("");
    setCoachAudio(null);
    try {
      formData.append("language", language);
      const res = await fetch("/api/voice", { method: "POST", headers: authHeaders(), body: formData });
      if (res.status === 401) return handleLogout();
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong");

      setTranscript(data.transcript || "");
      setDetectedLang(data.language || "");
      if (data.englishText && data.englishText !== data.transcript) {
        setEnglishTranslation(data.englishText);
      }
      if (data.coachTip) setCoachTip(data.coachTip);
      if (data.coachAudio) setCoachAudio(data.coachAudio);

      if (mode === "routine") {
        const days: RoutineDay[] = data.parsed?.days || [];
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
      // Saaras REST accepts at most 30 seconds.
      setTimeout(() => {
        if (recorder.state === "recording") {
          recorder.stop();
          setRecording(false);
        }
      }, 29000);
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

  function deleteLog(id: string) {
    setLogs((prev) => prev.filter((l) => l.id !== id));
  }

  function startEditRoutineDay(item: RoutineDay) {
    setEditingDay(item.day);
    setEditDraft({ ...item });
  }

  function saveEditRoutineDay() {
    if (!editDraft || !editingDay) return;
    setRoutinesByWeek((prev) => ({
      ...prev,
      [selectedWeekId]: (prev[selectedWeekId] || []).map((d) =>
        d.day === editingDay ? editDraft : d
      ),
    }));
    setEditingDay(null);
    setEditDraft(null);
  }

  function cancelEditRoutineDay() {
    setEditingDay(null);
    setEditDraft(null);
  }

  async function loadBuddy(targetHandle = buddyHandle) {
    const clean = targetHandle.trim().toLowerCase().replace(/^@/, "");
    if (!clean) return;
    setBuddyStatus("Looking up @" + clean + "...");
    try {
      const res = await fetch(`/api/buddy?handle=${encodeURIComponent(clean)}`, { headers: authHeaders() });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Buddy not found");
      setBuddyProfile(json.buddy);
      setBuddyName(json.buddy.name);
      setBuddyHandle(json.buddy.handle);
      setBuddyLogs(json.logs || []);
      setBuddyDare(json.activeDare || null);
      setBuddyStatus("");
    } catch (err: unknown) {
      setBuddyProfile(null);
      setBuddyLogs([]);
      setBuddyStatus(err instanceof Error ? err.message : "Could not find buddy");
    }
  }

  async function vouchBuddyLog(logId: string) {
    if (!buddyProfile || !user) return;
    setBuddyLogs((prev) => prev.map((l) => (l.id === logId ? { ...l, vouched: true } : l)));
    const res = await fetch("/api/buddy", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "vouch", targetHandle: buddyProfile.handle, logId }),
    });
    if (!res.ok) {
      setBuddyLogs((prev) => prev.map((l) => (l.id === logId ? { ...l, vouched: false } : l)));
      setBuddyStatus((await res.json()).error || "Couldn't vouch");
    }
  }

  async function sendDareToBuddy(e: React.FormEvent) {
    e.preventDefault();
    if (!buddyProfile || !user || !customDareTitle.trim()) return;
    const res = await fetch("/api/buddy", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        action: "dare",
        targetHandle: buddyProfile.handle,
        dare: { title: customDareTitle.trim() },
      }),
    });
    if (res.ok) {
      setBuddyStatus(`Sent "${customDareTitle.trim()}" to @${buddyProfile.handle}!`);
      setCustomDareTitle("");
    } else {
      setBuddyStatus((await res.json()).error || "Couldn't send the dare");
    }
  }

  if (!authChecked) return null;

  const globalStyles = (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap');
      * { box-sizing: border-box; }
      body {
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        background-color: #FAF6F5;
        color: #2A0B08;
        margin: 0;
      }
      @media (max-width: 800px) {
        .vouch-shell { flex-direction: column; }
        .vouch-side { width: 100% !important; border-right: none !important; padding: 1rem !important; }
        .vouch-side nav { display: flex !important; overflow-x: auto; }
        .vouch-side nav button { width: auto !important; white-space: nowrap; }
        .vouch-side nav > div { display: none; }
        .vouch-main { padding: 1.25rem 1rem 4rem !important; }
        .vouch-main h1 { font-size: 2rem !important; }
      }
      .vouch-box { border-radius: 24px; padding: 1.6rem; margin-bottom: 1.85rem; }
      .vouch-h2 { font-size: 1.2rem; color: #4A0904; margin: 0 0 0.4rem; }
      .vouch-muted { color: #6B4E4A; font-size: 0.92rem; }
      .vouch-error { color: #B91C1C; font-size: 0.92rem; margin-top: 6px; }
      .vouch-pill { border: none; border-radius: 999px; padding: 0.65rem 1.25rem; font-weight: 700; cursor: pointer; }
      .vouch-input { width: 100%; border: 1.5px solid #DEC4BF; border-radius: 12px; padding: 0.8rem 1rem; font: inherit; }
      .vouch-note { background: #FAF6F5; border: 1.5px solid #EBDAD7; border-radius: 14px; padding: 0.9rem 1.1rem; }
      .vouch-link { background: none; border: none; color: #6E1308; padding: 0; margin-top: 6px; cursor: pointer; }
      .vouch-card {
        background: #FFFFFF;
        border: 1.5px solid #EBDAD7;
        box-shadow: 0 10px 28px -10px rgba(74, 9, 4, 0.08);
      }
      .vouch-thin {
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        font-weight: 300;
        font-style: normal;
      }
      .vouch-btn-red {
        background: linear-gradient(135deg, #6E1308 0%, #4A0904 100%);
        color: #FFFFFF;
        box-shadow: 0 10px 22px -6px rgba(74, 9, 4, 0.42);
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }
      .vouch-btn-red:hover {
        transform: translateY(-1px);
        box-shadow: 0 14px 28px -6px rgba(74, 9, 4, 0.54);
      }
      @keyframes sparkPulse {
        0% { opacity: 0; transform: scale(0.35); }
        45% { opacity: 1; transform: scale(1.2); }
        100% { opacity: 0; transform: scale(0.6); }
      }
      @keyframes auraFade {
        0% { opacity: 0; }
        35% { opacity: 1; }
        100% { opacity: 0; }
      }
      @keyframes contentFadeIn {
        0% { opacity: 0.4; transform: translateY(6px); }
        100% { opacity: 1; transform: translateY(0); }
      }
      .vouch-spark-overlay {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.55);
        pointer-events: none;
        z-index: 30;
        animation: auraFade 0.36s ease-out forwards;
      }
      .vouch-spark-dot {
        position: absolute;
        border-radius: 999px;
        background: radial-gradient(circle, #FFFFFF 0%, #9E2417 45%, #4A0904 100%);
        box-shadow: 0 0 16px 4px rgba(110, 19, 8, 0.35);
        animation: sparkPulse 0.36s ease-in-out forwards;
      }
      .vouch-content-enter {
        animation: contentFadeIn 0.28s ease-out;
      }
    `}</style>
  );

  // --- HANDLE + PIN LOGIN SCREEN ---
  if (!user) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
          background: "#FAF6F5",
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        {globalStyles}
        <div
          className="vouch-card"
          style={{
            width: "100%",
            maxWidth: 480,
            borderRadius: 28,
            padding: "2.75rem 2.5rem",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: "1.25rem" }}>
            <img
              src="/vouch-logo.png"
              alt="Vouch Logo"
              style={{
                width: 118,
                height: 118,
                objectFit: "contain",
                marginBottom: "0.5rem",
              }}
            />
            <p className="vouch-thin" style={{ color: "#6E1308", fontSize: "1.08rem", margin: 0, textAlign: "center" }}>
              {dailyQuirk}
            </p>
          </div>

          <div style={{ display: "flex", gap: "0.6rem", marginBottom: "1.4rem" }}>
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
                  padding: "0.7rem",
                  borderRadius: 12,
                  border: authMode === m ? "1.5px solid #6E1308" : "1.5px solid #EBDAD7",
                  background: authMode === m ? "#F9EFED" : "#FFFFFF",
                  color: authMode === m ? "#4A0904" : "#6B4E4A",
                  fontWeight: authMode === m ? 700 : 400,
                  fontSize: "0.98rem",
                  cursor: "pointer",
                }}
              >
                {m === "signin" ? "Sign In" : "Create Account"}
              </button>
            ))}
          </div>

          <form onSubmit={handleAuthSubmit} style={{ display: "grid", gap: "1rem" }}>
            {authMode === "signup" && (
              <div>
                <label style={{ display: "block", fontSize: "0.92rem", fontWeight: 500, color: "#4A0904", marginBottom: "0.4rem" }}>
                  Your Name
                </label>
                <input
                  required
                  value={loginName}
                  onChange={(e) => setLoginName(e.target.value)}
                  placeholder="e.g. Gitika"
                  style={{
                    width: "100%",
                    padding: "0.9rem 1.05rem",
                    borderRadius: 14,
                    border: "1.5px solid #DEC4BF",
                    background: "#FFFFFF",
                    color: "#2A0B08",
                    fontSize: "1.02rem",
                    outline: "none",
                  }}
                />
              </div>
            )}

            <div>
              <label style={{ display: "block", fontSize: "0.92rem", fontWeight: 500, color: "#4A0904", marginBottom: "0.4rem" }}>
                Handle
              </label>
              <input
                required
                value={loginHandle}
                onChange={(e) => setLoginHandle(e.target.value)}
                placeholder="e.g. gitika26"
                style={{
                  width: "100%",
                  padding: "0.9rem 1.05rem",
                  borderRadius: 14,
                  border: "1.5px solid #DEC4BF",
                  background: "#FFFFFF",
                  color: "#2A0B08",
                  fontSize: "1.02rem",
                  outline: "none",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.92rem", fontWeight: 500, color: "#4A0904", marginBottom: "0.4rem" }}>
                PIN (4–8 digits)
              </label>
              <input
                required
                type="password"
                minLength={4}
                maxLength={8}
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                style={{
                  width: "100%",
                  padding: "0.9rem 1.05rem",
                  borderRadius: 14,
                  border: "1.5px solid #DEC4BF",
                  background: "#FFFFFF",
                  color: "#2A0B08",
                  fontSize: "1.02rem",
                  outline: "none",
                }}
              />
            </div>

            {authError && (
              <div style={{ fontSize: "0.94rem", color: "#B91C1C", fontWeight: 500 }}>
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="vouch-btn-red"
              style={{
                marginTop: "0.4rem",
                width: "100%",
                padding: "1rem",
                borderRadius: 14,
                border: "none",
                fontWeight: 700,
                fontSize: "1.05rem",
                cursor: "pointer",
              }}
            >
              {authLoading
                ? "Please wait..."
                : authMode === "signin"
                ? "Enter Vouch →"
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
    { id: "sports", label: "Sport Streaks", emoji: "🔥" },
    { id: "buddy", label: "Buddy & Dares", emoji: "🤝" },
    { id: "journal", label: "Voice Journal", emoji: "📓" },
  ];

  const SPARK_POSITIONS = [
    { top: "48%", left: "50%", size: 20, delay: "0ms" },
    { top: "38%", left: "43%", size: 12, delay: "30ms" },
    { top: "40%", left: "57%", size: 14, delay: "60ms" },
    { top: "56%", left: "45%", size: 10, delay: "80ms" },
    { top: "55%", left: "56%", size: 11, delay: "25ms" },
  ];

  const currentLangObj =
    INDIAN_LANGUAGES.find((l) => l.code === language) || INDIAN_LANGUAGES[0];

  return (
    <div
      className="vouch-shell"
      style={{
        minHeight: "100vh",
        display: "flex",
        background: "#FAF6F5",
        color: "#2A0B08",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {globalStyles}

      {/* LEFT SIDEBAR */}
      <aside
        className="vouch-side"
        style={{
          width: 292,
          flexShrink: 0,
          background: "#FFFFFF",
          borderRight: "1.5px solid #EBDAD7",
          padding: "1.75rem 1.25rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", padding: "0 0.25rem" }}>
          <img
            src="/vouch-logo.png"
            alt="Vouch Logo"
            style={{
              width: 60,
              height: 60,
              objectFit: "contain",
              flexShrink: 0,
            }}
          />
          <div>
            <div style={{ fontWeight: 800, fontSize: "1.55rem", letterSpacing: "0.04em", lineHeight: 1.05, color: "#4A0904" }}>
              VOUCH
            </div>
            <div className="vouch-thin" style={{ fontSize: "0.9rem", color: "#6E1308", marginTop: 2 }}>
              @{user.handle}
            </div>
          </div>
        </div>

        {/* Language selector */}
        <div>
          <div style={{ fontSize: "0.76rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.09em", color: "#6E1308", marginBottom: "0.45rem", paddingLeft: "0.25rem" }}>
            Sarvam Language 🇮🇳
          </div>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            style={{
              width: "100%",
              padding: "0.72rem 0.85rem",
              borderRadius: 12,
              border: "1.5px solid #DEC4BF",
              background: "#FFFFFF",
              color: "#4A0904",
              fontSize: "0.95rem",
              fontWeight: 500,
              cursor: "pointer",
              outline: "none",
            }}
          >
            {INDIAN_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label} — {lang.native}
              </option>
            ))}
          </select>
        </div>

        <nav style={{ display: "grid", gap: "0.4rem" }}>
          <div style={{ fontSize: "0.76rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.09em", color: "#6E1308", padding: "0 0.5rem 0.35rem" }}>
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
                  gap: "0.75rem",
                  width: "100%",
                  padding: "0.82rem 1rem",
                  borderRadius: 13,
                  border: active ? "1.5px solid #6E1308" : "1.5px solid transparent",
                  cursor: "pointer",
                  textAlign: "left",
                  fontSize: "1.02rem",
                  fontWeight: active ? 700 : 400,
                  background: active ? "#6E1308" : "transparent",
                  color: active ? "#FFFFFF" : "#3E221F",
                  transition: "all 0.15s ease",
                }}
              >
                <span style={{ fontSize: "1.12rem" }}>{item.emoji}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div style={{ flex: 1, overflowY: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 0.25rem 0.5rem" }}>
            <span style={{ fontSize: "0.76rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.09em", color: "#6E1308" }}>
              Your Weeks
            </span>
            <button
              type="button"
              onClick={addNewWeek}
              style={{
                background: "#F9EFED",
                border: "1px solid #DEC4BF",
                color: "#6E1308",
                fontSize: "0.8rem",
                fontWeight: 600,
                padding: "0.3rem 0.65rem",
                borderRadius: 9,
                cursor: "pointer",
              }}
            >
              + Older
            </button>
          </div>
          <div style={{ display: "grid", gap: "0.35rem" }}>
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
                    padding: "0.72rem 0.9rem",
                    borderRadius: 12,
                    border: `1.5px solid ${active ? "#6E1308" : "transparent"}`,
                    background: active ? "#F9EFED" : "transparent",
                    color: active ? "#4A0904" : "#5C423E",
                    fontSize: "0.94rem",
                    fontWeight: active ? 700 : 400,
                    cursor: "pointer",
                  }}
                >
                  <span>{w.label}</span>
                  {count > 0 && (
                    <span
                      style={{
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        padding: "0.15rem 0.55rem",
                        borderRadius: 999,
                        background: "#6E1308",
                        color: "#FFFFFF",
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
            borderTop: "1.5px solid #EBDAD7",
            paddingTop: "1.1rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontSize: "1.02rem", fontWeight: 700, color: "#4A0904" }}>{user.name}</div>
            <div className="vouch-thin" style={{ fontSize: "0.88rem", color: "#6E1308" }}>
              {overallDaysLogged} active days
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              background: "#FFFFFF",
              border: "1.5px solid #DEC4BF",
              color: "#6E1308",
              fontSize: "0.86rem",
              fontWeight: 600,
              padding: "0.45rem 0.85rem",
              borderRadius: 10,
              cursor: "pointer",
            }}
          >
            Log out
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main
        className="vouch-main"
        style={{
          position: "relative",
          flex: 1,
          padding: "2.75rem 3rem 5rem",
          maxWidth: 1120,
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
          <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "2.15rem", flexWrap: "wrap", gap: "1.25rem" }}>
            <div>
              <div style={{ fontSize: "0.86rem", color: "#6E1308", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                Week of {activeWeekLabel} · {currentLangObj.label}
              </div>
              <h1 style={{ fontSize: "2.75rem", fontWeight: 800, margin: "0.2rem 0 0", color: "#4A0904", letterSpacing: "-0.02em" }}>
                {NAV_ITEMS.find((n) => n.id === view)?.label}
              </h1>
              <p className="vouch-thin" style={{ color: "#5C423E", fontSize: "1.12rem", margin: "0.35rem 0 0" }}>
                {dailyQuirk}
              </p>
            </div>
            <div style={{ display: "flex", gap: "1rem" }}>
              <div className="vouch-card" style={{ borderRadius: 18, padding: "0.95rem 1.5rem", textAlign: "center", minWidth: 132 }}>
                <div style={{ fontSize: "1.85rem", fontWeight: 800, color: "#6E1308" }}>{formatDuration(totalWeekMinutes)}</div>
                <div style={{ fontSize: "0.78rem", color: "#6B4E4A", textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.06em" }}>This Week</div>
              </div>
              <div className="vouch-card" style={{ borderRadius: 18, padding: "0.95rem 1.5rem", textAlign: "center", minWidth: 132 }}>
                <div style={{ fontSize: "1.85rem", fontWeight: 800, color: "#4A0904" }}>{weekLogs.length}</div>
                <div style={{ fontSize: "0.78rem", color: "#6B4E4A", textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.06em" }}>Sessions</div>
              </div>
            </div>
          </header>

          {/* WEEKLY GOAL TRACKER */}
          {(view === "overview" || view === "routine") && (
            <section
              className="vouch-card"
              style={{
                borderRadius: 24,
                padding: "1.75rem 2rem",
                marginBottom: "2rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "1rem",
                  marginBottom: "1.1rem",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "0.8rem",
                      textTransform: "uppercase",
                      letterSpacing: "0.1em",
                      color: "#6E1308",
                      fontWeight: 700,
                    }}
                  >
                    Weekly Goal Tracker
                  </div>
                  <div
                    className="vouch-thin"
                    style={{
                      fontSize: "1.5rem",
                      color: "#2A0B08",
                      marginTop: 4,
                    }}
                  >
                    {progressPct >= 100
                      ? "Goal crushed — great work this week."
                      : `${completedGoalDays} of ${weeklyGoal} days completed this week`}
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                  <span style={{ fontSize: "0.92rem", fontWeight: 500, color: "#5C423E" }}>
                    Target:
                  </span>
                  <button
                    type="button"
                    onClick={() => setWeeklyGoalOverride(Math.max(1, weeklyGoal - 1))}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      border: "1.5px solid #DEC4BF",
                      background: "#FFFFFF",
                      color: "#6E1308",
                      fontSize: "1.1rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    −
                  </button>
                  <span
                    style={{
                      minWidth: 32,
                      textAlign: "center",
                      fontWeight: 800,
                      color: "#4A0904",
                      fontSize: "1.15rem",
                    }}
                  >
                    {weeklyGoal}d
                  </span>
                  <button
                    type="button"
                    onClick={() => setWeeklyGoalOverride(Math.min(7, weeklyGoal + 1))}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      border: "1.5px solid #DEC4BF",
                      background: "#FFFFFF",
                      color: "#6E1308",
                      fontSize: "1.1rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    +
                  </button>
                  <span
                    style={{
                      marginLeft: "0.45rem",
                      fontSize: "0.95rem",
                      fontWeight: 800,
                      color: "#FFFFFF",
                      padding: "0.35rem 0.9rem",
                      borderRadius: 999,
                      background: "#6E1308",
                    }}
                  >
                    {progressPct}%
                  </span>
                </div>
              </div>

              <div
                style={{
                  width: "100%",
                  height: 16,
                  borderRadius: 999,
                  background: "#F2E5E3",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${progressPct}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #6E1308 0%, #9E2417 100%)",
                    transition: "width 0.4s ease",
                  }}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  gap: "0.6rem",
                  marginTop: "1.1rem",
                }}
              >
                {DAYS.map((day) => {
                  const done = weekLogs.some((l) => l.dayName === day);
                  return (
                    <div
                      key={day}
                      style={{
                        textAlign: "center",
                        padding: "0.55rem 0.3rem",
                        borderRadius: 12,
                        fontSize: "0.88rem",
                        fontWeight: done ? 700 : 500,
                        background: done ? "#6E1308" : "#FAF6F5",
                        color: done ? "#FFFFFF" : "#6B4E4A",
                        border: done ? "1.5px solid #6E1308" : "1.5px solid #EBDAD7",
                      }}
                    >
                      {day.slice(0, 3)} {done ? "✓" : ""}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* WEEKLY RECAP CARD */}
          {view === "overview" && (
            <section
              style={{
                borderRadius: 24,
                padding: "2rem 2.25rem",
                marginBottom: "2rem",
                background: "linear-gradient(135deg, #4A0904 0%, #6E1308 60%, #8A1E11 100%)",
                color: "#FFFFFF",
                boxShadow: "0 18px 40px -12px rgba(74, 9, 4, 0.45)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  gap: "1rem",
                  marginBottom: "1.5rem",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "0.8rem",
                      textTransform: "uppercase",
                      letterSpacing: "0.14em",
                      color: "rgba(255, 255, 255, 0.8)",
                      fontWeight: 600,
                    }}
                  >
                    Weekly Recap · {activeWeekLabel}
                  </div>
                  <div
                    style={{
                      fontSize: "2rem",
                      fontWeight: 700,
                      marginTop: "0.25rem",
                      letterSpacing: "-0.01em",
                    }}
                  >
                    {user.name}&apos;s Highlight Reel
                  </div>
                </div>

                <button
                  type="button"
                  onClick={copyRecapText}
                  style={{
                    padding: "0.65rem 1.25rem",
                    borderRadius: 999,
                    border: "1.5px solid rgba(255, 255, 255, 0.45)",
                    background: recapCopied ? "#FFFFFF" : "rgba(255, 255, 255, 0.14)",
                    color: recapCopied ? "#4A0904" : "#FFFFFF",
                    fontSize: "0.94rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {recapCopied ? "Copied! ✓" : "Copy Recap"}
                </button>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                  gap: "1rem",
                  marginBottom: "1.4rem",
                }}
              >
                <div style={{ padding: "1.1rem 1.2rem", borderRadius: 16, background: "rgba(255, 255, 255, 0.12)", border: "1px solid rgba(255, 255, 255, 0.2)" }}>
                  <div style={{ fontSize: "0.76rem", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.85, fontWeight: 600 }}>Total Time</div>
                  <div style={{ fontSize: "1.75rem", fontWeight: 800, marginTop: 4 }}>{formatDuration(totalWeekMinutes)}</div>
                </div>

                <div style={{ padding: "1.1rem 1.2rem", borderRadius: 16, background: "rgba(255, 255, 255, 0.12)", border: "1px solid rgba(255, 255, 255, 0.2)" }}>
                  <div style={{ fontSize: "0.76rem", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.85, fontWeight: 600 }}>Top Sport</div>
                  <div style={{ fontSize: "1.3rem", fontWeight: 700, marginTop: 8 }}>
                    {topSportStat ? `${SPORT_META[topSportStat.sport].emoji} ${SPORT_META[topSportStat.sport].label}` : "—"}
                  </div>
                </div>

                <div style={{ padding: "1.1rem 1.2rem", borderRadius: 16, background: "rgba(255, 255, 255, 0.12)", border: "1px solid rgba(255, 255, 255, 0.2)" }}>
                  <div style={{ fontSize: "0.76rem", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.85, fontWeight: 600 }}>Best Streak</div>
                  <div style={{ fontSize: "1.75rem", fontWeight: 800, marginTop: 4 }}>{bestStreak}w</div>
                </div>

                <div style={{ padding: "1.1rem 1.2rem", borderRadius: 16, background: "rgba(255, 255, 255, 0.12)", border: "1px solid rgba(255, 255, 255, 0.2)" }}>
                  <div style={{ fontSize: "0.76rem", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.85, fontWeight: 600 }}>Vouched</div>
                  <div style={{ fontSize: "1.75rem", fontWeight: 800, marginTop: 4 }}>{vouchedCount}/{weekLogs.length}</div>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "0.98rem",
                  borderTop: "1px solid rgba(255, 255, 255, 0.22)",
                  paddingTop: "1rem",
                  opacity: 0.95,
                }}
              >
                <span className="vouch-thin">{dailyQuirk}</span>
                <span style={{ fontWeight: 700, letterSpacing: "0.05em" }}>VOUCH · @{user.handle}</span>
              </div>
            </section>
          )}

          {/* SPORT STREAKS */}
          {(view === "overview" || view === "sports") && (
            <section style={{ marginBottom: "2rem" }}>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 700, margin: "0 0 1rem", color: "#4A0904" }}>
                Your Sport Streaks &amp; Time
              </h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "1.1rem" }}>
                {sportStats.map((st) => {
                  const meta = SPORT_META[st.sport];
                  return (
                    <div
                      key={st.sport}
                      className="vouch-card"
                      style={{
                        borderRadius: 20,
                        padding: "1.4rem 1.5rem",
                        border: `1.5px solid ${meta.border}`,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.55rem" }}>
                        <span style={{ fontWeight: 700, fontSize: "1.2rem", color: "#4A0904" }}>
                          {meta.emoji} {meta.label}
                        </span>
                        <span style={{ fontSize: "0.84rem", fontWeight: 700, padding: "0.28rem 0.7rem", borderRadius: 999, background: meta.bg, color: meta.color }}>
                          🔥 {st.weekStreak}w
                        </span>
                      </div>
                      <div className="vouch-thin" style={{ fontSize: "0.9rem", color: "#6B4E4A", marginBottom: "1rem" }}>
                        {meta.quirk}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                        <div>
                          <div style={{ fontSize: "0.72rem", color: "#6B4E4A", fontWeight: 600, letterSpacing: "0.06em" }}>THIS WEEK</div>
                          <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#2A0B08", marginTop: 2 }}>
                            {st.weekDays}d · {formatDuration(st.weekMinutes)}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: "0.72rem", color: "#6B4E4A", fontWeight: 600, letterSpacing: "0.06em" }}>ALL TIME</div>
                          <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#6E1308", marginTop: 2 }}>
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

          {/* VOICE / TEXT INPUT */}
          {(view === "log" || view === "routine") && (
            <section className="vouch-card" style={{ borderRadius: 24, padding: "1.85rem", marginBottom: "1.85rem" }}>
              <form onSubmit={handleTextSubmit}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.85rem", flexWrap: "wrap", gap: "0.75rem" }}>
                  <label style={{ fontSize: "1.18rem", fontWeight: 600, color: "#4A0904" }}>
                    {mode === "routine"
                      ? `Build your routine for ${activeWeekLabel} (${currentLangObj.label})`
                      : `Speak or type in any Indian language (${currentLangObj.label})`}
                  </label>
                  {mode === "log" && (
                    <select
                      value={selectedLogDay}
                      onChange={(e) => setSelectedLogDay(e.target.value)}
                      style={{
                        background: "#FFFFFF",
                        border: "1.5px solid #DEC4BF",
                        color: "#4A0904",
                        borderRadius: 11,
                        padding: "0.5rem 0.9rem",
                        fontSize: "0.95rem",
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
                    padding: "1rem 1.2rem",
                    borderRadius: 14,
                    border: "1.5px solid #DEC4BF",
                    background: "#FFFFFF",
                    color: "#2A0B08",
                    fontSize: "1.08rem",
                    fontWeight: 400,
                    outline: "none",
                  }}
                />

                <div style={{ display: "flex", gap: "0.9rem", marginTop: "1.15rem", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={toggleRecording}
                    disabled={loading}
                    className={recording ? "" : "vouch-btn-red"}
                    style={{
                      flex: "1 1 200px",
                      padding: "0.95rem 1.5rem",
                      borderRadius: 14,
                      border: "none",
                      cursor: "pointer",
                      fontSize: "1.04rem",
                      fontWeight: 700,
                      background: recording ? "#B91C1C" : undefined,
                      color: "#FFFFFF",
                    }}
                  >
                    {recording ? "⏹ Stop Recording" : `🎙️ Speak (${currentLangObj.label})`}
                  </button>
                  <button
                    type="submit"
                    disabled={loading || recording}
                    style={{
                      flex: "1 1 200px",
                      padding: "0.95rem 1.5rem",
                      borderRadius: 14,
                      border: "1.5px solid #6E1308",
                      cursor: "pointer",
                      fontSize: "1.04rem",
                      fontWeight: 700,
                      background: "#FFFFFF",
                      color: "#6E1308",
                    }}
                  >
                    {loading ? "Running Sarvam AI..." : "Run from Text →"}
                  </button>
                </div>
              </form>

              {transcript && (
                <div style={{ marginTop: "1.15rem", padding: "0.95rem 1.15rem", borderRadius: 14, background: "#FAF6F5", border: "1px solid #EBDAD7", fontSize: "1rem", color: "#4A0904" }}>
                  <strong>Saaras Heard ({detectedLang || currentLangObj.label}):</strong>{" "}
                  <span className="vouch-thin">&ldquo;{transcript}&rdquo;</span>
                  {englishTranslation && (
                    <div style={{ marginTop: "0.45rem", fontSize: "0.96rem", color: "#5C423E" }}>
                      <strong>Translated:</strong> {englishTranslation}
                    </div>
                  )}
                </div>
              )}

              {coachTip && (
                <div
                  style={{
                    marginTop: "1rem",
                    padding: "1.1rem 1.25rem",
                    borderRadius: 16,
                    background: "#F9EFED",
                    border: "1.5px solid #DEC4BF",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "1rem",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ flex: "1 1 260px" }}>
                    <div style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#6E1308" }}>
                      Sarvam Coach Tip
                    </div>
                    <div className="vouch-thin" style={{ fontSize: "1.08rem", color: "#2A0B08", marginTop: 4 }}>
                      {coachTip}
                    </div>
                  </div>
                  {coachAudio && (
                    <button
                      type="button"
                      onClick={() => playCoachAudio(coachAudio)}
                      className="vouch-btn-red"
                      style={{
                        padding: "0.65rem 1.2rem",
                        borderRadius: 999,
                        border: "none",
                        fontSize: "0.92rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {playingAudio ? "Speaking... 🔊" : "🔊 Hear Coach"}
                    </button>
                  )}
                </div>
              )}

              {error && (
                <div style={{ marginTop: "1rem", fontSize: "0.96rem", color: "#B91C1C", fontWeight: 500 }}>
                  <strong>Error:</strong> {error}
                </div>
              )}
            </section>
          )}

          {/* PENDING LOG CONFIRM */}
          {mode === "log" && pendingLog && (
            <section
              className="vouch-card"
              style={{
                marginBottom: "1.85rem",
                padding: "1.6rem",
                borderRadius: 20,
                border: "2px solid #6E1308",
              }}
            >
              <div style={{ fontWeight: 700, color: "#6E1308", fontSize: "1.2rem", marginBottom: "0.6rem" }}>
                Confirm workout for {selectedLogDay}
              </div>
              <div style={{ fontSize: "1.12rem", marginBottom: "1.15rem", color: "#2A0B08" }}>
                {SPORT_META[pendingLog.sport]?.emoji} <strong>{SPORT_META[pendingLog.sport]?.label}</strong> ·{" "}
                {pendingLog.duration_minutes} mins — {pendingLog.details?.summary}
              </div>
              <button
                type="button"
                onClick={confirmLog}
                className="vouch-btn-red"
                style={{ width: "100%", padding: "0.95rem", borderRadius: 14, border: "none", fontSize: "1.05rem", fontWeight: 700, cursor: "pointer" }}
              >
                Save Workout Log ✓
              </button>
            </section>
          )}

          {/* WEEKLY ROUTINE LIST + INLINE EDIT */}
          {(view === "routine" || view === "overview") && (
            <section style={{ marginBottom: "2rem" }}>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 700, margin: "0 0 1rem", color: "#4A0904" }}>
                Weekly Routine · {activeWeekLabel}
              </h2>
              {!currentRoutine || currentRoutine.length === 0 ? (
                <div className="vouch-card vouch-thin" style={{ padding: "1.5rem", borderRadius: 18, color: "#5C423E", fontSize: "1.04rem" }}>
                  No routine yet — open <strong style={{ fontWeight: 700, color: "#4A0904" }}>Weekly Routine</strong> in the sidebar to speak or type your plan.
                </div>
              ) : (
                <div style={{ display: "grid", gap: "0.75rem" }}>
                  {currentRoutine.map((item) => {
                    const meta = item.sport ? SPORT_META[item.sport] : null;
                    const logged = weekLogs.some((l) => l.dayName === item.day);
                    const isEditing = editingDay === item.day && editDraft !== null;

                    if (isEditing && editDraft) {
                      return (
                        <div
                          key={item.day}
                          className="vouch-card"
                          style={{
                            padding: "1.25rem 1.4rem",
                            borderRadius: 18,
                            border: "2px solid #6E1308",
                            display: "grid",
                            gap: "0.9rem",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                            <span style={{ fontWeight: 700, fontSize: "1.1rem", color: "#4A0904" }}>{item.day}</span>
                            <label style={{ display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.95rem", fontWeight: 600, color: "#6E1308", cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={editDraft.is_rest_day}
                                onChange={(e) =>
                                  setEditDraft({
                                    ...editDraft,
                                    is_rest_day: e.target.checked,
                                    sport: e.target.checked ? null : editDraft.sport || "gym",
                                  })
                                }
                              />
                              Rest Day
                            </label>
                          </div>

                          {!editDraft.is_rest_day && (
                            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                              <select
                                value={editDraft.sport || "gym"}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, sport: e.target.value as Sport })
                                }
                                style={{
                                  padding: "0.65rem 0.85rem",
                                  borderRadius: 11,
                                  border: "1.5px solid #DEC4BF",
                                  background: "#FFFFFF",
                                  color: "#4A0904",
                                  fontSize: "0.96rem",
                                  fontWeight: 600,
                                }}
                              >
                                {SPORTS.map((s) => (
                                  <option key={s} value={s}>
                                    {SPORT_META[s].emoji} {SPORT_META[s].label}
                                  </option>
                                ))}
                              </select>

                              <input
                                value={editDraft.session_name}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, session_name: e.target.value })
                                }
                                placeholder="Session name (e.g. Upper Body)"
                                style={{
                                  flex: "1 1 200px",
                                  padding: "0.65rem 0.9rem",
                                  borderRadius: 11,
                                  border: "1.5px solid #DEC4BF",
                                  background: "#FFFFFF",
                                  color: "#2A0B08",
                                  fontSize: "0.96rem",
                                }}
                              />

                              <input
                                type="number"
                                min={5}
                                max={300}
                                value={editDraft.minutes}
                                onChange={(e) =>
                                  setEditDraft({
                                    ...editDraft,
                                    minutes: Math.max(5, Number(e.target.value) || 0),
                                  })
                                }
                                style={{
                                  width: 90,
                                  padding: "0.65rem 0.75rem",
                                  borderRadius: 11,
                                  border: "1.5px solid #DEC4BF",
                                  background: "#FFFFFF",
                                  color: "#2A0B08",
                                  fontSize: "0.96rem",
                                }}
                              />
                            </div>
                          )}

                          <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              onClick={cancelEditRoutineDay}
                              style={{
                                padding: "0.55rem 1.05rem",
                                borderRadius: 10,
                                border: "1.5px solid #DEC4BF",
                                background: "#FFFFFF",
                                color: "#5C423E",
                                fontSize: "0.92rem",
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={saveEditRoutineDay}
                              className="vouch-btn-red"
                              style={{
                                padding: "0.55rem 1.15rem",
                                borderRadius: 10,
                                border: "none",
                                fontSize: "0.92rem",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              Save ✓
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={item.day}
                        className="vouch-card"
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "1rem",
                          padding: "1.05rem 1.4rem",
                          borderRadius: 17,
                          border: logged ? "1.5px solid #6E1308" : "1.5px solid #EBDAD7",
                          background: logged ? "#F9EFED" : "#FFFFFF",
                        }}
                      >
                        <div style={{ fontSize: "1.05rem" }}>
                          <span style={{ fontWeight: 700, color: "#4A0904" }}>{item.day}</span>{" "}
                          <span className="vouch-thin" style={{ color: "#5C423E" }}>
                            — {item.is_rest_day ? "Rest & Recovery" : item.session_name}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                          <span style={{ fontSize: "0.94rem", fontWeight: 700, color: meta ? meta.color : "#6E1308" }}>
                            {logged ? "✅ Done · " : ""}
                            {item.is_rest_day ? "Rest" : `${meta?.emoji} ${meta?.label} · ${item.minutes}m`}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEditRoutineDay(item)}
                            title={`Edit ${item.day}`}
                            style={{
                              padding: "0.4rem 0.85rem",
                              borderRadius: 9,
                              border: "1.5px solid #DEC4BF",
                              background: "#FFFFFF",
                              color: "#6E1308",
                              fontSize: "0.86rem",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* LOGGED WORKOUTS */}
          {(view === "overview" || view === "log") && weekLogs.length > 0 && (
            <section style={{ marginBottom: "2rem" }}>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 700, margin: "0 0 1rem", color: "#4A0904" }}>
                Logged Workouts · {activeWeekLabel}
              </h2>
              <div style={{ display: "grid", gap: "0.75rem" }}>
                {weekLogs.map((log) => {
                  const meta = SPORT_META[log.sport];
                  return (
                    <div
                      key={log.id}
                      className="vouch-card"
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "1rem",
                        padding: "1.1rem 1.4rem",
                        borderRadius: 17,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "1.08rem", color: "#4A0904" }}>
                          {meta?.emoji} {meta?.label} · {log.duration_minutes}m{" "}
                          <span style={{ fontWeight: 500, color: "#6E1308" }}>({log.dayName})</span>
                        </div>
                        <div className="vouch-thin" style={{ fontSize: "0.95rem", color: "#5C423E", marginTop: 2 }}>
                          {log.details?.summary} · {log.timestamp}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "0.55rem" }}>
                        <span
                          style={{
                            alignSelf: "center",
                            padding: "0.4rem 0.85rem",
                            borderRadius: 999,
                            border: "1.5px solid #DEC4BF",
                            background: log.vouched ? "#6E1308" : "#FFFFFF",
                            color: log.vouched ? "#FFFFFF" : "#6B4E4A",
                            fontSize: "0.85rem",
                            fontWeight: 700,
                          }}
                        >
                          {log.vouched ? `✓ Vouched by ${log.vouchedBy || "buddy"}` : "Awaiting buddy"}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteLog(log.id)}
                          title="Delete log"
                          style={{
                            padding: "0.48rem 0.75rem",
                            borderRadius: 10,
                            border: "1.5px solid #F5C2C0",
                            background: "#FFF5F5",
                            color: "#B91C1C",
                            fontSize: "0.88rem",
                            fontWeight: 700,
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

          {view === "routine" && (
            <ScanCard
              token={user.token}
              language={language}
              onRoutine={(days) => setRoutinesByWeek((prev) => ({ ...prev, [selectedWeekId]: days }))}
            />
          )}

          {/* VOICE JOURNAL */}
          {view === "journal" && (
            <section className="vouch-card vouch-box">
              <h2 className="vouch-h2">How did it feel?</h2>
              <p className="vouch-muted">Talk for up to 30 seconds. Sarvam Dictate removes the ums and writes it up. Only you see these.</p>
              <DictateButton
                token={user.token}
                language={language}
                label="Record a note"
                onText={(text) =>
                  setNotes((prev) =>
                    [{ id: Date.now().toString(), text, createdAt: new Date().toISOString() }, ...prev].slice(0, 100)
                  )
                }
              />
              <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
                {notes.map((n) => (
                  <div key={n.id} className="vouch-note">
                    <div className="vouch-muted">{new Date(n.createdAt).toLocaleString()}</div>
                    <div dir="auto">{n.text}</div>
                    <button
                      type="button"
                      className="vouch-link"
                      onClick={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))}
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* BUDDY & DARES */}
          {view === "buddy" && (
            <section style={{ display: "grid", gap: "1.4rem" }}>
              <div className="vouch-card" style={{ borderRadius: 24, padding: "1.8rem" }}>
                <div style={{ fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.1em", color: "#6E1308", fontWeight: 700, marginBottom: "0.7rem" }}>
                  Pair by Handle
                </div>
                <div style={{ display: "flex", gap: "0.8rem", flexWrap: "wrap" }}>
                  <input
                    value={buddyHandle}
                    onChange={(e) => setBuddyHandle(e.target.value)}
                    placeholder="Enter buddy handle (e.g. aarav)"
                    style={{
                      flex: "1 1 240px",
                      padding: "0.85rem 1.1rem",
                      borderRadius: 13,
                      border: "1.5px solid #DEC4BF",
                      background: "#FFFFFF",
                      color: "#2A0B08",
                      fontSize: "1.02rem",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => loadBuddy()}
                    className="vouch-btn-red"
                    style={{ padding: "0.85rem 1.5rem", borderRadius: 13, border: "none", fontSize: "1rem", fontWeight: 700, cursor: "pointer" }}
                  >
                    Connect &amp; Refresh
                  </button>
                </div>
                {buddyStatus && (
                  <div style={{ marginTop: "0.8rem", fontSize: "0.96rem", color: "#6E1308", fontWeight: 500 }}>
                    {buddyStatus}
                  </div>
                )}
              </div>

              {activeDare && (
                <div className="vouch-card" style={{ borderRadius: 22, padding: "1.5rem 1.75rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: "0.78rem", textTransform: "uppercase", letterSpacing: "0.1em", color: "#6E1308", fontWeight: 700 }}>
                      Dare from {activeDare.fromBuddy}
                    </div>
                    <div style={{ fontWeight: 700, color: "#4A0904", fontSize: "1.2rem", marginTop: 4 }}>
                      {activeDare.status === "completed" ? "Completed: " : "🔥 "}
                      {activeDare.title}
                    </div>
                    <div className="vouch-thin" style={{ fontSize: "0.98rem", color: "#5C423E", marginTop: 2 }}>
                      {activeDare.description}
                    </div>
                  </div>
                  {activeDare.status === "active" && (
                    <DareProof token={user.token} language={language} onDone={setActiveDare} />
                  )}
                  {activeDare.proof && (
                    <div className="vouch-muted" style={{ width: "100%" }}>
                      &ldquo;{activeDare.proof}&rdquo;
                      {typeof activeDare.proofScore === "number" &&
                        ` · Prism: ${Math.round(activeDare.proofScore * 100)}% sounds complete`}
                    </div>
                  )}
                </div>
              )}

              {buddyProfile && (
                <div className="vouch-card" style={{ borderRadius: 24, padding: "1.8rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.15rem", flexWrap: "wrap", gap: "0.5rem" }}>
                    <div>
                      <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#4A0904" }}>
                        {buddyProfile.name}&apos;s Feed
                      </div>
                      <div className="vouch-thin" style={{ fontSize: "0.92rem", color: "#6E1308" }}>@{buddyProfile.handle}</div>
                    </div>
                  </div>

                  {buddyDare && (
                    <div className="vouch-note" style={{ marginBottom: 16 }}>
                      <strong>{buddyDare.title}</strong> · {buddyDare.status}
                      {buddyDare.proof && <div dir="auto">&ldquo;{buddyDare.proof}&rdquo;</div>}
                      {typeof buddyDare.proofScore === "number" && (
                        <div className="vouch-muted">Prism: {Math.round(buddyDare.proofScore * 100)}% sounds complete</div>
                      )}
                    </div>
                  )}

                  <form onSubmit={sendDareToBuddy} style={{ display: "flex", gap: "0.75rem", marginBottom: "1.4rem", flexWrap: "wrap" }}>
                    <input
                      value={customDareTitle}
                      onChange={(e) => setCustomDareTitle(e.target.value)}
                      placeholder={`Send a dare to ${buddyProfile.name} (e.g. 50 squats!)`}
                      style={{
                        flex: "1 1 240px",
                        padding: "0.8rem 1.05rem",
                        borderRadius: 12,
                        border: "1.5px solid #DEC4BF",
                        background: "#FFFFFF",
                        color: "#2A0B08",
                        fontSize: "0.98rem",
                      }}
                    />
                    <button
                      type="submit"
                      style={{
                        padding: "0.8rem 1.35rem",
                        borderRadius: 12,
                        border: "1.5px solid #6E1308",
                        background: "#F9EFED",
                        color: "#6E1308",
                        fontWeight: 700,
                        fontSize: "0.96rem",
                        cursor: "pointer",
                      }}
                    >
                      Send Dare
                    </button>
                  </form>

                  {buddyLogs.length === 0 ? (
                    <p className="vouch-thin" style={{ color: "#5C423E", margin: 0, fontSize: "1rem" }}>
                      {buddyProfile.name} hasn&apos;t logged any workouts yet — send a dare to get them moving.
                    </p>
                  ) : (
                    <div style={{ display: "grid", gap: "0.75rem" }}>
                      {buddyLogs.slice(0, 6).map((log) => {
                        const meta = SPORT_META[log.sport];
                        return (
                          <div
                            key={log.id}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "1rem",
                              padding: "1rem 1.25rem",
                              borderRadius: 16,
                              background: "#FAF6F5",
                              border: "1.5px solid #EBDAD7",
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: "1.05rem", color: "#4A0904" }}>
                                {meta?.emoji} {meta?.label} · {log.duration_minutes}m{" "}
                                <span style={{ fontWeight: 500, color: "#6E1308" }}>({log.dayName})</span>
                              </div>
                              <div className="vouch-thin" style={{ fontSize: "0.94rem", color: "#5C423E" }}>
                                {log.details?.summary}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={log.vouched}
                              onClick={() => vouchBuddyLog(log.id)}
                              className={log.vouched ? "" : "vouch-btn-red"}
                              style={{
                                padding: "0.52rem 1.1rem",
                                borderRadius: 999,
                                border: log.vouched ? "1.5px solid #6E1308" : "none",
                                background: log.vouched ? "#F9EFED" : undefined,
                                color: log.vouched ? "#6E1308" : "#FFFFFF",
                                fontSize: "0.88rem",
                                fontWeight: 700,
                                cursor: log.vouched ? "default" : "pointer",
                              }}
                            >
                              {log.vouched ? "✓ Vouched" : "Vouch"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}