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

const INDIAN_LANGUAGES: { code: string; label: string; native: string }[] = [
  { code: "unknown", label: "Auto-Detect", native: "Any Indian Lang" },
  { code: "en-IN", label: "English", native: "English (India)" },
  { code: "hi-IN", label: "Hindi", native: "हिन्दी" },
  { code: "bn-IN", label: "Bengali", native: "বাংলা" },
  { code: "ta-IN", label: "Tamil", native: "தமிழ்" },
  { code: "te-IN", label: "Telugu", native: "తెలుగు" },
  { code: "kn-IN", label: "Kannada", native: "ಕನ್ನಡ" },
  { code: "ml-IN", label: "Malayalam", native: "മലയാളം" },
  { code: "mr-IN", label: "Marathi", native: "मराठी" },
  { code: "gu-IN", label: "Gujarati", native: "ગુજરાતી" },
  { code: "pa-IN", label: "Punjabi", native: "ਪੰਜਾਬੀ" },
];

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

  // Load user session from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("vouch_current_user");
      if (saved) setUser(JSON.parse(saved));
    } catch {
      // ignore
    } finally {
      setAuthChecked(true);
    }
  }, []);

  // Fetch user data from /api/sync
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function fetchData() {
      const defaultWeeks = getDefaultWeeks();
      try {
        const res = await fetch(`/api/sync?handle=${encodeURIComponent(user!.handle)}`);
        const json = await res.json();
        if (cancelled) return;

        const saved = json?.data;
        if (saved) {
          const loadedWeeks = saved.weeks?.length ? saved.weeks : defaultWeeks;
          setWeeks(loadedWeeks);
          setSelectedWeekId(loadedWeeks[0].id);
          setRoutinesByWeek(saved.routinesByWeek || {});
          setLogs(saved.logs || []);
          setActiveDare(saved.activeDare || null);
          setBuddyName(saved.buddyName || "Aarav");
          setBuddyHandle(saved.buddyHandle || "");
        } else {
          setWeeks(defaultWeeks);
          setSelectedWeekId(defaultWeeks[0].id);
          setRoutinesByWeek({});
          setLogs([]);
          setActiveDare(null);
        }
      } catch {
        if (!cancelled) {
          setWeeks(defaultWeeks);
          setSelectedWeekId(defaultWeeks[0].id);
        }
      } finally {
        if (!cancelled) setHydrated(true);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Auto-save user data to /api/sync
  useEffect(() => {
    if (!user || !hydrated) return;
    const timer = setTimeout(() => {
      fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle: user.handle,
          data: { weeks, routinesByWeek, logs, activeDare, buddyName, buddyHandle },
        }),
      }).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [user, hydrated, weeks, routinesByWeek, logs, activeDare, buddyName, buddyHandle]);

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
      : "Just getting started ✨";
    const summary = [
      `Vouch. Weekly Recap — ${activeWeekLabel}`,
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
      const res = await fetch("/api/voice", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong");

      setTranscript(data.transcript || "");
      setDetectedLang(data.language || "");
      if (data.englishText && data.englishText !== data.transcript) {
        setEnglishTranslation(data.englishText);
      }
      if (data.coachTip) setCoachTip(data.coachTip);
      if (data.coachAudio) {
        setCoachAudio(data.coachAudio);
      }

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

  function completeDare() {
    if (!activeDare) return;
    setActiveDare({ ...activeDare, status: "completed" });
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
      const res = await fetch(`/api/buddy?handle=${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Buddy not found");
      setBuddyProfile(json.buddy);
      setBuddyName(json.buddy.name);
      setBuddyHandle(json.buddy.handle);
      setBuddyLogs(json.logs || []);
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
    await fetch("/api/buddy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "vouch",
        targetHandle: buddyProfile.handle,
        fromName: user.name,
        logId,
      }),
    });
  }

  async function sendDareToBuddy(e: React.FormEvent) {
    e.preventDefault();
    if (!buddyProfile || !user || !customDareTitle.trim()) return;
    const res = await fetch("/api/buddy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "dare",
        targetHandle: buddyProfile.handle,
        fromName: user.name,
        dare: {
          title: customDareTitle.trim(),
          description: `Sent live by ${user.name} (@${user.handle})`,
        },
      }),
    });
    if (res.ok) {
      setBuddyStatus(`Sent "${customDareTitle.trim()}" to @${buddyProfile.handle}! ✨`);
      setCustomDareTitle("");
    }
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

  // --- HANDLE + PIN LOGIN SCREEN ---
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
            )}

            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "#5c0818", marginBottom: "0.35rem" }}>
                Handle
              </label>
              <input
                required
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

            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "#5c0818", marginBottom: "0.35rem" }}>
                4-Digit PIN
              </label>
              <input
                required
                type="password"
                minLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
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

  const currentLangObj =
    INDIAN_LANGUAGES.find((l) => l.code === language) || INDIAN_LANGUAGES[0];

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
          gap: "1.35rem",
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

        {/* 10 Indian Languages Selector (Sarvam AI) */}
        <div style={{ padding: "0 0.35rem" }}>
          <div style={{ fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#9e1b35", marginBottom: "0.35rem" }}>
            Sarvam Language 🇮🇳
          </div>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            style={{
              width: "100%",
              padding: "0.55rem 0.7rem",
              borderRadius: 11,
              border: "1px solid rgba(122, 14, 36, 0.28)",
              background: "rgba(255, 253, 249, 0.94)",
              color: "#5c0818",
              fontSize: "0.82rem",
              fontWeight: 600,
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
                Week of {activeWeekLabel} · {currentLangObj.label}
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

          {(view === "overview" || view === "routine") && (
            <section
              className="vouch-glass"
              style={{
                borderRadius: 22,
                padding: "1.35rem 1.5rem",
                marginBottom: "1.75rem",
                border: "1px solid rgba(122, 14, 36, 0.22)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.75rem",
                  marginBottom: "0.85rem",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "0.7rem",
                      textTransform: "uppercase",
                      letterSpacing: "0.1em",
                      color: "#9e1b35",
                      fontWeight: 700,
                    }}
                  >
                    Weekly Goal Tracker
                  </div>
                  <div
                    className="vouch-serif"
                    style={{
                      fontSize: "1.25rem",
                      fontStyle: "italic",
                      fontWeight: 700,
                      color: "#5c0818",
                      marginTop: 2,
                    }}
                  >
                    {progressPct >= 100
                      ? "Goal crushed — you are in your era! ✨"
                      : `${completedGoalDays} of ${weeklyGoal} days glowing this week`}
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#7a4a54" }}>
                    Target:
                  </span>
                  <button
                    type="button"
                    onClick={() => setWeeklyGoalOverride(Math.max(1, weeklyGoal - 1))}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      border: "1px solid rgba(122, 14, 36, 0.25)",
                      background: "rgba(255, 253, 249, 0.9)",
                      color: "#7a0e24",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    −
                  </button>
                  <span
                    style={{
                      minWidth: 24,
                      textAlign: "center",
                      fontWeight: 800,
                      color: "#5c0818",
                      fontSize: "0.95rem",
                    }}
                  >
                    {weeklyGoal}d
                  </span>
                  <button
                    type="button"
                    onClick={() => setWeeklyGoalOverride(Math.min(7, weeklyGoal + 1))}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      border: "1px solid rgba(122, 14, 36, 0.25)",
                      background: "rgba(255, 253, 249, 0.9)",
                      color: "#7a0e24",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    +
                  </button>
                  <span
                    style={{
                      marginLeft: "0.35rem",
                      fontSize: "0.82rem",
                      fontWeight: 800,
                      color: "#7a0e24",
                      padding: "0.24rem 0.65rem",
                      borderRadius: 999,
                      background: "rgba(122, 14, 36, 0.1)",
                    }}
                  >
                    {progressPct}%
                  </span>
                </div>
              </div>

              <div
                style={{
                  width: "100%",
                  height: 14,
                  borderRadius: 999,
                  background: "rgba(122, 14, 36, 0.1)",
                  overflow: "hidden",
                  boxShadow: "inset 0 1px 3px rgba(92, 8, 24, 0.12)",
                }}
              >
                <div
                  style={{
                    width: `${progressPct}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #7a0e24 0%, #be3e58 100%)",
                    boxShadow: "0 0 14px rgba(158, 27, 53, 0.45)",
                    transition: "width 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  gap: "0.4rem",
                  marginTop: "0.85rem",
                }}
              >
                {DAYS.map((day) => {
                  const done = weekLogs.some((l) => l.dayName === day);
                  return (
                    <div
                      key={day}
                      style={{
                        textAlign: "center",
                        padding: "0.35rem 0.2rem",
                        borderRadius: 10,
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        background: done
                          ? "linear-gradient(135deg, #7a0e24, #9e1b35)"
                          : "rgba(255, 253, 249, 0.8)",
                        color: done ? "#fffdf7" : "#7a4a54",
                        border: done
                          ? "1px solid transparent"
                          : "1px solid rgba(122, 14, 36, 0.14)",
                        boxShadow: done ? "0 4px 10px -2px rgba(122, 14, 36, 0.3)" : "none",
                      }}
                    >
                      {day.slice(0, 3)} {done ? "✓" : ""}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {view === "overview" && (
            <section
              style={{
                position: "relative",
                overflow: "hidden",
                borderRadius: 24,
                padding: "1.65rem 1.85rem",
                marginBottom: "1.85rem",
                background:
                  "linear-gradient(135deg, #5c0818 0%, #7a0e24 55%, #9e1b35 100%)",
                color: "#fffdf7",
                boxShadow:
                  "0 18px 42px -12px rgba(92, 8, 24, 0.52), inset 0 1px 0 rgba(255, 253, 247, 0.22)",
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: -60,
                  right: -40,
                  width: 220,
                  height: 220,
                  borderRadius: "999px",
                  background:
                    "radial-gradient(circle, rgba(255, 253, 247, 0.18) 0%, transparent 70%)",
                  pointerEvents: "none",
                }}
              />

              <div
                style={{
                  position: "relative",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  gap: "1rem",
                  marginBottom: "1.25rem",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "0.7rem",
                      textTransform: "uppercase",
                      letterSpacing: "0.14em",
                      color: "rgba(255, 253, 247, 0.78)",
                      fontWeight: 700,
                    }}
                  >
                    Weekly Recap Card · {activeWeekLabel}
                  </div>
                  <div
                    className="vouch-serif"
                    style={{
                      fontSize: "1.65rem",
                      fontStyle: "italic",
                      fontWeight: 700,
                      marginTop: "0.2rem",
                    }}
                  >
                    {user.name}&apos;s Highlight Reel ✨
                  </div>
                </div>

                <button
                  type="button"
                  onClick={copyRecapText}
                  style={{
                    padding: "0.5rem 1rem",
                    borderRadius: 999,
                    border: "1px solid rgba(255, 253, 247, 0.35)",
                    background: recapCopied
                      ? "#fffdf7"
                      : "rgba(255, 253, 247, 0.14)",
                    color: recapCopied ? "#5c0818" : "#fffdf7",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    backdropFilter: "blur(8px)",
                    transition: "all 0.2s ease",
                  }}
                >
                  {recapCopied ? "Copied! ✓" : "Copy Recap 📋"}
                </button>
              </div>

              <div
                style={{
                  position: "relative",
                  display: "grid",
                  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                  gap: "0.85rem",
                  marginBottom: "1.15rem",
                }}
              >
                <div
                  style={{
                    padding: "0.85rem 1rem",
                    borderRadius: 16,
                    background: "rgba(255, 253, 247, 0.1)",
                    border: "1px solid rgba(255, 253, 247, 0.16)",
                  }}
                >
                  <div style={{ fontSize: "0.66rem", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.78, fontWeight: 700 }}>
                    Total Time
                  </div>
                  <div style={{ fontSize: "1.35rem", fontWeight: 800, marginTop: 3 }}>
                    {formatDuration(totalWeekMinutes)}
                  </div>
                </div>

                <div
                  style={{
                    padding: "0.85rem 1rem",
                    borderRadius: 16,
                    background: "rgba(255, 253, 247, 0.1)",
                    border: "1px solid rgba(255, 253, 247, 0.16)",
                  }}
                >
                  <div style={{ fontSize: "0.66rem", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.78, fontWeight: 700 }}>
                    Top Sport
                  </div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 800, marginTop: 5 }}>
                    {topSportStat
                      ? `${SPORT_META[topSportStat.sport].emoji} ${SPORT_META[topSportStat.sport].label}`
                      : "—"}
                  </div>
                </div>

                <div
                  style={{
                    padding: "0.85rem 1rem",
                    borderRadius: 16,
                    background: "rgba(255, 253, 247, 0.1)",
                    border: "1px solid rgba(255, 253, 247, 0.16)",
                  }}
                >
                  <div style={{ fontSize: "0.66rem", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.78, fontWeight: 700 }}>
                    Best Streak
                  </div>
                  <div style={{ fontSize: "1.35rem", fontWeight: 800, marginTop: 3 }}>
                    🔥 {bestStreak}w
                  </div>
                </div>

                <div
                  style={{
                    padding: "0.85rem 1rem",
                    borderRadius: 16,
                    background: "rgba(255, 253, 247, 0.1)",
                    border: "1px solid rgba(255, 253, 247, 0.16)",
                  }}
                >
                  <div style={{ fontSize: "0.66rem", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.78, fontWeight: 700 }}>
                    Vouched
                  </div>
                  <div style={{ fontSize: "1.35rem", fontWeight: 800, marginTop: 3 }}>
                    🤝 {vouchedCount}/{weekLogs.length}
                  </div>
                </div>
              </div>

              <div
                style={{
                  position: "relative",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "0.82rem",
                  borderTop: "1px solid rgba(255, 253, 247, 0.16)",
                  paddingTop: "0.8rem",
                  opacity: 0.9,
                }}
              >
                <span className="vouch-serif" style={{ fontStyle: "italic" }}>
                  &ldquo;{dailyQuirk}&rdquo;
                </span>
                <span style={{ fontWeight: 700, letterSpacing: "0.04em" }}>
                  Vouch. · @{user.handle}
                </span>
              </div>
            </section>
          )}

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
                      ? `Manifest your routine for ${activeWeekLabel} (${currentLangObj.label}) ✨`
                      : `Speak or type in any Indian language (${currentLangObj.label}) 🎙️`}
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
                    {recording ? "⏹ Stop Recording" : `🎙️ Speak (${currentLangObj.label})`}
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
                    {loading ? "Running Sarvam AI..." : "Run from Text →"}
                  </button>
                </div>
              </form>

              {transcript && (
                <div style={{ marginTop: "0.9rem", padding: "0.7rem 0.95rem", borderRadius: 12, background: "rgba(122, 14, 36, 0.07)", fontSize: "0.86rem", color: "#5c0818" }}>
                  <strong>Saaras Heard ({detectedLang || currentLangObj.label}):</strong>{" "}
                  <em className="vouch-serif">&ldquo;{transcript}&rdquo;</em>
                  {englishTranslation && (
                    <div style={{ marginTop: "0.35rem", fontSize: "0.82rem", color: "#7a4a54" }}>
                      <strong>Mayura Translated:</strong> {englishTranslation}
                    </div>
                  )}
                </div>
              )}

              {coachTip && (
                <div
                  style={{
                    marginTop: "0.85rem",
                    padding: "0.85rem 1rem",
                    borderRadius: 14,
                    background: "linear-gradient(135deg, rgba(122,14,36,0.1), rgba(158,27,53,0.06))",
                    border: "1px solid rgba(122, 14, 36, 0.25)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.75rem",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ flex: "1 1 220px" }}>
                    <div style={{ fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#9e1b35" }}>
                      Sarvam Coach Tip ✨
                    </div>
                    <div className="vouch-serif" style={{ fontSize: "0.96rem", fontStyle: "italic", color: "#5c0818", marginTop: 2 }}>
                      {coachTip}
                    </div>
                  </div>
                  {coachAudio && (
                    <button
                      type="button"
                      onClick={() => playCoachAudio(coachAudio)}
                      className="vouch-btn-wine"
                      style={{
                        padding: "0.48rem 0.95rem",
                        borderRadius: 999,
                        border: "none",
                        fontSize: "0.78rem",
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
                    const isEditing = editingDay === item.day && editDraft !== null;

                    if (isEditing && editDraft) {
                      return (
                        <div
                          key={item.day}
                          className="vouch-glass"
                          style={{
                            padding: "1rem 1.15rem",
                            borderRadius: 15,
                            border: "1px solid rgba(122, 14, 36, 0.45)",
                            display: "grid",
                            gap: "0.75rem",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                            <span style={{ fontWeight: 700, color: "#5c0818" }}>{item.day}</span>
                            <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.82rem", fontWeight: 600, color: "#7a0e24", cursor: "pointer" }}>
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
                            <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap" }}>
                              <select
                                value={editDraft.sport || "gym"}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, sport: e.target.value as Sport })
                                }
                                style={{
                                  padding: "0.5rem 0.7rem",
                                  borderRadius: 10,
                                  border: "1px solid rgba(122, 14, 36, 0.28)",
                                  background: "rgba(255, 253, 249, 0.95)",
                                  color: "#5c0818",
                                  fontSize: "0.84rem",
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
                                  flex: "1 1 160px",
                                  padding: "0.5rem 0.75rem",
                                  borderRadius: 10,
                                  border: "1px solid rgba(122, 14, 36, 0.28)",
                                  background: "rgba(255, 253, 249, 0.95)",
                                  color: "#3d0814",
                                  fontSize: "0.84rem",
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
                                  width: 78,
                                  padding: "0.5rem 0.65rem",
                                  borderRadius: 10,
                                  border: "1px solid rgba(122, 14, 36, 0.28)",
                                  background: "rgba(255, 253, 249, 0.95)",
                                  color: "#3d0814",
                                  fontSize: "0.84rem",
                                }}
                              />
                            </div>
                          )}

                          <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              onClick={cancelEditRoutineDay}
                              style={{
                                padding: "0.4rem 0.85rem",
                                borderRadius: 9,
                                border: "1px solid rgba(122, 14, 36, 0.24)",
                                background: "rgba(255, 253, 249, 0.9)",
                                color: "#7a4a54",
                                fontSize: "0.78rem",
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={saveEditRoutineDay}
                              className="vouch-btn-wine"
                              style={{
                                padding: "0.4rem 0.95rem",
                                borderRadius: 9,
                                border: "none",
                                fontSize: "0.78rem",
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
                        className="vouch-glass"
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "0.75rem",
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
                        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                          <span style={{ fontSize: "0.78rem", fontWeight: 700, color: meta ? meta.color : "#9e1b35" }}>
                            {logged ? "✅ Slayed · " : ""}
                            {item.is_rest_day ? "💤 Protected" : `${meta?.emoji} ${meta?.label} · ${item.minutes}m`}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEditRoutineDay(item)}
                            title={`Edit ${item.day}`}
                            style={{
                              padding: "0.28rem 0.62rem",
                              borderRadius: 8,
                              border: "1px solid rgba(122, 14, 36, 0.22)",
                              background: "rgba(255, 253, 249, 0.85)",
                              color: "#7a0e24",
                              fontSize: "0.72rem",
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
            <section style={{ display: "grid", gap: "1.25rem" }}>
              <div className="vouch-glass" style={{ borderRadius: 22, padding: "1.5rem" }}>
                <div style={{ fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.1em", color: "#9e1b35", fontWeight: 700, marginBottom: "0.5rem" }}>
                  Pair by Handle 🤝
                </div>
                <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
                  <input
                    value={buddyHandle}
                    onChange={(e) => setBuddyHandle(e.target.value)}
                    placeholder="Enter buddy handle (e.g. aarav)"
                    style={{
                      flex: "1 1 200px",
                      padding: "0.72rem 1rem",
                      borderRadius: 12,
                      border: "1px solid rgba(122, 14, 36, 0.28)",
                      background: "rgba(255, 253, 249, 0.95)",
                      color: "#3d0814",
                      fontSize: "0.92rem",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => loadBuddy()}
                    className="vouch-btn-wine"
                    style={{ padding: "0.72rem 1.3rem", borderRadius: 12, border: "none", fontWeight: 700, cursor: "pointer" }}
                  >
                    Connect &amp; Refresh
                  </button>
                </div>
                {buddyStatus && (
                  <div style={{ marginTop: "0.65rem", fontSize: "0.84rem", color: "#7a0e24", fontWeight: 500 }}>
                    {buddyStatus}
                  </div>
                )}
              </div>

              {activeDare && (
                <div className="vouch-glass" style={{ borderRadius: 20, padding: "1.25rem 1.4rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.1em", color: "#9e1b35", fontWeight: 700 }}>
                      Dare from {activeDare.fromBuddy}
                    </div>
                    <div style={{ fontWeight: 700, color: "#5c0818", fontSize: "1.02rem", marginTop: 2 }}>
                      {activeDare.status === "completed" ? "✨ Completed: " : "🔥 "}
                      {activeDare.title}
                    </div>
                    <div className="vouch-serif" style={{ fontSize: "0.86rem", fontStyle: "italic", color: "#7a4a54" }}>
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
              )}

              {buddyProfile && (
                <div className="vouch-glass" style={{ borderRadius: 22, padding: "1.5rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: "0.5rem" }}>
                    <div>
                      <div className="vouch-serif" style={{ fontSize: "1.3rem", fontStyle: "italic", fontWeight: 700, color: "#5c0818" }}>
                        {buddyProfile.name}&apos;s Feed
                      </div>
                      <div style={{ fontSize: "0.76rem", color: "#9e1b35" }}>@{buddyProfile.handle}</div>
                    </div>
                  </div>

                  <form onSubmit={sendDareToBuddy} style={{ display: "flex", gap: "0.6rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
                    <input
                      value={customDareTitle}
                      onChange={(e) => setCustomDareTitle(e.target.value)}
                      placeholder={`Send a dare to ${buddyProfile.name} (e.g. 50 squats!)`}
                      style={{
                        flex: "1 1 200px",
                        padding: "0.65rem 0.9rem",
                        borderRadius: 11,
                        border: "1px solid rgba(122, 14, 36, 0.25)",
                        background: "rgba(255, 253, 249, 0.95)",
                        color: "#3d0814",
                        fontSize: "0.88rem",
                      }}
                    />
                    <button
                      type="submit"
                      style={{
                        padding: "0.65rem 1.1rem",
                        borderRadius: 11,
                        border: "1px solid rgba(122, 14, 36, 0.3)",
                        background: "rgba(122, 14, 36, 0.1)",
                        color: "#7a0e24",
                        fontWeight: 700,
                        fontSize: "0.84rem",
                        cursor: "pointer",
                      }}
                    >
                      Send Dare ⚡
                    </button>
                  </form>

                  {buddyLogs.length === 0 ? (
                    <p className="vouch-serif" style={{ fontStyle: "italic", color: "#7a4a54", margin: 0, fontSize: "0.9rem" }}>
                      {buddyProfile.name} hasn&apos;t logged any workouts yet — send a dare to get them moving!
                    </p>
                  ) : (
                    <div style={{ display: "grid", gap: "0.6rem" }}>
                      {buddyLogs.slice(0, 6).map((log) => {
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
                              borderRadius: 14,
                              background: "rgba(255, 253, 249, 0.9)",
                              border: "1px solid rgba(122, 14, 36, 0.14)",
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "#5c0818" }}>
                                {meta?.emoji} {meta?.label} · {log.duration_minutes}m{" "}
                                <span style={{ fontWeight: 500, color: "#9e1b35" }}>({log.dayName})</span>
                              </div>
                              <div className="vouch-serif" style={{ fontSize: "0.82rem", fontStyle: "italic", color: "#7a4a54" }}>
                                {log.details?.summary}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={log.vouched}
                              onClick={() => vouchBuddyLog(log.id)}
                              className={log.vouched ? "" : "vouch-btn-wine"}
                              style={{
                                padding: "0.4rem 0.85rem",
                                borderRadius: 999,
                                border: log.vouched ? "1px solid rgba(122, 14, 36, 0.35)" : "none",
                                background: log.vouched ? "rgba(122, 14, 36, 0.1)" : undefined,
                                color: log.vouched ? "#7a0e24" : "#fffdf7",
                                fontSize: "0.76rem",
                                fontWeight: 700,
                                cursor: log.vouched ? "default" : "pointer",
                              }}
                            >
                              {log.vouched ? "✓ Vouched" : "Vouch 🤝"}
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