"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { LANGUAGES, findLanguage } from "@/lib/languages";
import ScanCard from "./components/ScanCard";
import DareProof from "./components/DareProof";
import DictateButton from "./components/DictateButton";
import DuoView from "./components/DuoView";
import FinderView from "./components/FinderView";
import { ProofPanel, PhotoViewer } from "./components/Photos";
import SkipToday from "./components/SkipToday";
import RecapPost from "./components/RecapPost";
import { api } from "./components/api";

type Mode = "routine" | "log";
type View = "overview" | "routine" | "log" | "sports" | "buddy" | "journal" | "duo" | "finder";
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
    emoji: "",
    color: "#6E1308",
    bg: "#F9EFED",
    border: "#E3C5C0",
    quirk: "Picking up heavy things & putting down the stress",
  },
  running: {
    label: "Running",
    emoji: "",
    color: "#80180D",
    bg: "#FAF0EE",
    border: "#E6C7C2",
    quirk: "Main character energy, one kilometer at a time",
  },
  cycling: {
    label: "Cycling",
    emoji: "",
    color: "#4A0904",
    bg: "#F7ECEA",
    border: "#DFBEBA",
    quirk: "Chasing wind & pretending hills are flat",
  },
  swimming: {
    label: "Swimming",
    emoji: "",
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

  // Voice / Sarvam 4-Model Pipeline State
  const [mode, setMode] = useState<Mode>("log");
  const [language, setLanguage] = useState<string>("unknown");
  const [detectedLang, setDetectedLang] = useState<string>("");
  const [text, setText] = useState("");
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
  const [buddies, setBuddies] = useState<{ handle: string; name: string }[]>([]);
  const [requests, setRequests] = useState<{ handle: string; name: string }[]>([]);
  const [proofs, setProofs] = useState<Record<string, { status: string; reason: string }>>({});
  const [buddyProofs, setBuddyProofs] = useState<Record<string, { status: string; reason: string }>>({});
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
        setProofs(json.proofs || {});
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
        setProofs(json.proofs || {});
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
    setBuddies([]);
    setRequests([]);
    setProofs({});
    setBuddyProofs({});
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
    setText("");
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
      setBuddyProofs(json.proofs || {});
      setBuddyDare(json.activeDare || null);
      setBuddyStatus("");
    } catch (err: unknown) {
      setBuddyProfile(null);
      setBuddyLogs([]);
      setBuddyStatus(err instanceof Error ? err.message : "Could not find buddy");
    }
  }

  async function loadConnections() {
    if (!user) return;
    try {
      const r = await api(user.token, "/api/buddy");
      setBuddies(r.buddies);
      setRequests(r.requests);
    } catch {
      // try again on the next tick
    }
  }

  useEffect(() => {
    if (!user) return;
    loadConnections();
    const timer = setInterval(loadConnections, 20000);
    return () => clearInterval(timer);
  }, [user, view]);

  async function buddyAction(action: "request" | "accept" | "decline" | "remove", handle: string) {
    if (!user) return;
    const clean = handle.trim().toLowerCase().replace(/^@/, "");
    if (!clean) return;
    try {
      const r = await api(user.token, "/api/buddy", { action, targetHandle: clean });
      setBuddyStatus(action === "request" ? (r.status === "sent" ? `Request sent to @${clean}.` : `You and @${clean} are buddies.`) : "");
      if (action === "request") setBuddyHandle("");
      if (action === "remove") setBuddyProfile(null);
      await loadConnections();
    } catch (e) {
      setBuddyStatus((e as Error).message);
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

  // --- SIGN IN ---
  if (!user) {
    return (
      <div className="login">
        <div className="vouch-card vouch-box" style={{ width: "100%", maxWidth: 400, textAlign: "center" }}>
          <img src="/vouch-logo.png" alt="Vouch" style={{ width: 96, height: 96, objectFit: "contain" }} />
          <p className="vouch-muted">Say your workout. Your buddy vouches for it.</p>
          <div className="seg">
            {(["signin", "signup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={authMode === m ? "on" : ""}
                onClick={() => {
                  setAuthMode(m);
                  setAuthError("");
                }}
              >
                {m === "signin" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>
          <form onSubmit={handleAuthSubmit}>
            {authMode === "signup" && (
              <input className="vouch-input" required aria-label="Your name" placeholder="Your name" value={loginName} onChange={(e) => setLoginName(e.target.value)} />
            )}
            <input className="vouch-input" required aria-label="Handle" placeholder="Handle, e.g. gitika26" value={loginHandle} onChange={(e) => setLoginHandle(e.target.value)} />
            <input className="vouch-input" required type="password" aria-label="PIN" placeholder="PIN (4–8 digits)" minLength={4} maxLength={8} inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} />
            {authError && <div className="vouch-error">{authError}</div>}
            <button type="submit" disabled={authLoading} className="vouch-btn-red vouch-pill">
              {authLoading ? "Please wait…" : authMode === "signin" ? "Enter Vouch →" : "Create account →"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const NAV_ITEMS: { id: View; label: string; emoji: string }[] = [
    { id: "overview", label: "Home", emoji: "" },
    { id: "routine", label: "Routine", emoji: "" },
    { id: "sports", label: "Streaks", emoji: "" },
    { id: "buddy", label: "Buddy & Dares", emoji: "" },
    { id: "duo", label: "Duo", emoji: "" },
    { id: "finder", label: "Find Buddies", emoji: "" },
    { id: "journal", label: "Journal", emoji: "" },
  ];

  const todayName = DAYS[(new Date().getDay() + 6) % 7];
  const isThisWeek = selectedWeekId === getDefaultWeeks()[0].id;
  const todayPlan = currentRoutine?.find((d) => d.day === todayName);

  // "Skip today?" is always about the current week, whichever week is on screen.
  const thisWeekId = getDefaultWeeks()[0].id;
  const planToday = routinesByWeek[thisWeekId]?.find((d) => d.day === todayName);
  const doneToday = logs.some((l) => l.weekId === thisWeekId && l.dayName === todayName);

  // Days planned in the week on screen that have passed with nothing logged.
  const missedDays = (routinesByWeek[selectedWeekId] ?? [])
    .filter((d) => d.sport && (!isThisWeek || DAYS.indexOf(d.day) < DAYS.indexOf(todayName)))
    .filter((d) => !weekLogs.some((l) => l.dayName === d.day))
    .map((d) => d.day);

  function logTenMinutes() {
    const entry: LoggedWorkout = {
      sport: planToday?.sport || "gym",
      duration_minutes: 10,
      details: { summary: "10-minute version" },
      confidence: 1,
      id: Date.now().toString(),
      dayName: todayName,
      weekId: thisWeekId,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      vouched: false,
    };
    setLogs((prev) => [entry, ...prev]);
    setSelectedWeekId(thisWeekId);
  }

  const composer = (
    <section className="vouch-card hero">
      <h2 className="vouch-h2">{mode === "routine" ? "Describe your week" : "What did you train?"}</h2>
      <p className="vouch-muted">Tap and speak in any of 22 Indian languages or English (up to 30 seconds).</p>
      <button
        type="button"
        aria-label={recording ? "Stop recording" : "Start recording"}
        className={`mic vouch-btn-red${recording ? " live" : ""}`}
        onClick={toggleRecording}
        disabled={loading}
      >
        {recording ? "■" : <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>}
      </button>
      <div className="vouch-muted">{loading ? "Sarvam is working on it…" : recording ? "Listening… tap to stop" : ""}</div>

      <form className="composer" onSubmit={handleTextSubmit}>
        <input className="vouch-input" aria-label="Type instead" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type it here" />
        {mode === "log" && (
          <select className="vouch-input" style={{ width: 130 }} aria-label="Day" value={selectedLogDay} onChange={(e) => setSelectedLogDay(e.target.value)}>
            {DAYS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        )}
        <button type="submit" className="vouch-pill" disabled={loading || recording || !text.trim()}>
          {mode === "routine" ? "Build" : "Log"}
        </button>
      </form>

      {error && <div className="vouch-error">{error}</div>}
      {transcript && (
        <div className="vouch-note result" dir="auto">
          <div className="vouch-muted">Heard</div>
          &ldquo;{transcript}&rdquo;
          {englishTranslation && <div className="vouch-muted">{englishTranslation}</div>}
        </div>
      )}
      {coachTip && (
        <div className="vouch-note result row">
          <div dir="auto">
            <div className="vouch-muted">Coach</div>
            {coachTip}
          </div>
          {coachAudio && (
            <button type="button" className="vouch-btn-red vouch-pill" onClick={() => playCoachAudio(coachAudio)}>
              {playingAudio ? "Speaking…" : "Hear"}
            </button>
          )}
        </div>
      )}
      {mode === "log" && pendingLog && (
        <div className="vouch-note result row">
          <div>
            <strong>
              {SPORT_META[pendingLog.sport]?.emoji} {SPORT_META[pendingLog.sport]?.label} · {pendingLog.duration_minutes}m
            </strong>
            <div className="vouch-muted">{pendingLog.details?.summary}</div>
          </div>
          <button type="button" className="vouch-btn-red vouch-pill" onClick={confirmLog}>
            Save for {selectedLogDay.slice(0, 3)} ✓
          </button>
        </div>
      )}
    </section>
  );

  const goalCard = (
    <section className="vouch-card vouch-box">
      <div className="row">
        <h2 className="vouch-h2">Weekly goal</h2>
        <div className="wrap" style={{ gap: 6 }}>
          <button type="button" className="step" aria-label="Lower goal" onClick={() => setWeeklyGoalOverride(Math.max(1, weeklyGoal - 1))}>−</button>
          <strong>{weeklyGoal}d</strong>
          <button type="button" className="step" aria-label="Raise goal" onClick={() => setWeeklyGoalOverride(Math.min(7, weeklyGoal + 1))}>+</button>
        </div>
      </div>
      <div className="vouch-muted">
        {progressPct >= 100 ? "Goal crushed. Great work." : `${completedGoalDays} of ${weeklyGoal} days done`}
      </div>
      <div className="bar">
        <div style={{ width: `${progressPct}%` }} />
      </div>
      <div className="days">
        {DAYS.map((day) => (
          <div key={day} className={`day${weekLogs.some((l) => l.dayName === day) ? " on" : ""}`}>{day.slice(0, 3)}</div>
        ))}
      </div>
    </section>
  );

  const logList = (
    <section className="vouch-card vouch-box">
      <h2 className="vouch-h2">This week&apos;s workouts</h2>
      {weekLogs.length === 0 && <p className="vouch-muted">Nothing yet. Your first one is a tap on the mic away.</p>}
      {weekLogs.map((log) => (
        <div key={log.id} className="logrow">
        <div className="item">
          <div>
            <strong>
              {SPORT_META[log.sport]?.emoji} {SPORT_META[log.sport]?.label} · {log.duration_minutes}m
            </strong>
            <div className="vouch-muted">
              {log.dayName} · {log.details?.summary}
            </div>
          </div>
          <div className="wrap" style={{ flexWrap: "nowrap" }}>
            <span className={`tag${log.vouched ? " on" : ""}`}>
              {log.vouched ? `✓ ${log.vouchedBy || "Vouched"}` : "Awaiting buddy"}
            </span>
            <button type="button" className="vouch-link" aria-label="Delete workout" onClick={() => deleteLog(log.id)}>✕</button>
          </div>
        </div>
          <ProofPanel
            token={user.token}
            logId={log.id}
            proof={proofs[log.id]}
            vouched={log.vouched}
            onProof={(p) => setProofs((prev) => ({ ...prev, [log.id]: p }))}
          />
        </div>
      ))}
    </section>
  );

  const recap = (
    <section className="recap">
      <div className="row">
        <strong>Weekly recap</strong>
        <button type="button" onClick={copyRecapText}>{recapCopied ? "Copied ✓" : "Copy"}</button>
      </div>
      <div className="stats">
        <div><small>Total time</small><strong>{formatDuration(totalWeekMinutes)}</strong></div>
        <div><small>Top sport</small><strong>{topSportStat ? SPORT_META[topSportStat.sport].label : "—"}</strong></div>
        <div><small>Best streak</small><strong>{bestStreak}w</strong></div>
        <div><small>Vouched</small><strong>{vouchedCount}/{weekLogs.length}</strong></div>
      </div>
      <small>{dailyQuirk}</small>
    </section>
  );

  const routineList = (
    <section className="vouch-card vouch-box">
      <h2 className="vouch-h2">Your week</h2>
      {!currentRoutine?.length && <p className="vouch-muted">No routine yet. Speak one, type one or scan your chart.</p>}
      {currentRoutine?.map((item) =>
        editingDay === item.day && editDraft ? (
          <div key={item.day} className="item" style={{ display: "grid" }}>
            <div className="row">
              <strong>{item.day}</strong>
              <label className="vouch-muted">
                <input
                  type="checkbox"
                  checked={editDraft.is_rest_day}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, is_rest_day: e.target.checked, sport: e.target.checked ? null : editDraft.sport || "gym" })
                  }
                />{" "}
                Rest day
              </label>
            </div>
            {!editDraft.is_rest_day && (
              <div className="wrap" style={{ flexWrap: "nowrap" }}>
                <select className="vouch-input" style={{ width: 140 }} aria-label="Sport" value={editDraft.sport || "gym"} onChange={(e) => setEditDraft({ ...editDraft, sport: e.target.value as Sport })}>
                  {SPORTS.map((s) => (
                    <option key={s} value={s}>{SPORT_META[s].label}</option>
                  ))}
                </select>
                <input className="vouch-input" aria-label="Session name" value={editDraft.session_name} onChange={(e) => setEditDraft({ ...editDraft, session_name: e.target.value })} />
                <input className="vouch-input" style={{ width: 90 }} aria-label="Minutes" type="number" min={5} max={300} value={editDraft.minutes} onChange={(e) => setEditDraft({ ...editDraft, minutes: Number(e.target.value) || 0 })} />
              </div>
            )}
            <div className="wrap">
              <button type="button" className="vouch-btn-red vouch-pill" onClick={saveEditRoutineDay}>Save</button>
              <button type="button" className="vouch-link" onClick={cancelEditRoutineDay}>Cancel</button>
            </div>
          </div>
        ) : (
          <div key={item.day} className="item">
            <div>
              <strong>{item.day}</strong>
              <div className="vouch-muted">
                {item.is_rest_day || !item.sport
                  ? "Rest and recovery"
                  : `${SPORT_META[item.sport]?.emoji} ${item.session_name} · ${item.minutes}m`}
              </div>
            </div>
            <div className="wrap">
              {weekLogs.some((l) => l.dayName === item.day) && <span className="tag on">Done</span>}
              <button type="button" className="vouch-link" onClick={() => startEditRoutineDay(item)}>Edit</button>
            </div>
          </div>
        )
      )}
    </section>
  );

  return (
    <div className="vouch-shell">
      <aside className="side">
        <div className="brand">
          <img src="/vouch-logo.png" alt="" />
          VOUCH
        </div>

        <nav className="nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={view === item.id ? "on" : ""}
              onClick={() => {
                if (view === item.id) return;
                setView(item.id);
                if (item.id === "routine") switchMode("routine");
                if (item.id === "overview") switchMode("log");
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <label>
          <div className="label">Language</div>
          <select className="vouch-input" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {INDIAN_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.code === "unknown" ? "Auto-detect" : `${lang.label} · ${lang.native}`}
              </option>
            ))}
          </select>
        </label>

        <div>
          <div className="row">
            <div className="label">Weeks</div>
            <button type="button" className="vouch-link" style={{ paddingBottom: 6 }} onClick={addNewWeek}>+ Older</button>
          </div>
          {weeks.map((w) => {
            const count = logs.filter((l) => l.weekId === w.id).length;
            return (
              <button key={w.id} type="button" className={`week${w.id === selectedWeekId ? " on" : ""}`} onClick={() => setSelectedWeekId(w.id)}>
                <span>{w.label}</span>
                {count > 0 && <span className="count">{count}</span>}
              </button>
            );
          })}
        </div>

        <div className="me">
          <div>
            <strong>{user.name}</strong>
            <div className="vouch-muted">@{user.handle}</div>
          </div>
          <button type="button" className="vouch-link" onClick={handleLogout}>Log out</button>
        </div>
      </aside>

      <main className="vouch-main">
        <header className="top">
          <div>
            <div className="vouch-muted">Week of {activeWeekLabel}</div>
            <h1>{view === "overview" ? `Hi ${user.name} ` : NAV_ITEMS.find((n) => n.id === view)?.label}</h1>
          </div>
          <div className="wrap">
            <span className="tag">{formatDuration(totalWeekMinutes)} this week</span>
            <span className="tag">{weekLogs.length} sessions</span>
          </div>
        </header>

        {view !== "overview" && view !== "routine" && error && <div className="vouch-error">{error}</div>}

        {view === "overview" && (
          <div className="cols">
            <div className="stack">
              {composer}
              {logList}
            </div>
            <div className="stack">
              <SkipToday
                token={user.token}
                handle={user.handle}
                name={user.name}
                language={language}
                days={overallDaysLogged}
                task={planToday?.sport ? `${planToday.session_name}, ${planToday.minutes} minutes` : "a short workout"}
                done={doneToday}
                onDidTen={logTenMinutes}
              />
              {isThisWeek && (
                <section className="vouch-card vouch-box">
                  <h2 className="vouch-h2">Today · {todayName}</h2>
                  {!todayPlan ? (
                    <p className="vouch-muted">No plan for today. Build one in Routine.</p>
                  ) : todayPlan.is_rest_day || !todayPlan.sport ? (
                    <p>Rest and recovery </p>
                  ) : (
                    <p>
                      {SPORT_META[todayPlan.sport]?.emoji} <strong>{todayPlan.session_name}</strong> · {todayPlan.minutes}m
                    </p>
                  )}
                </section>
              )}
              {activeDare?.status === "active" && (
                <section className="vouch-card vouch-box">
                  <h2 className="vouch-h2">Dare from {activeDare.fromBuddy}</h2>
                  <p>{activeDare.title}</p>
                  <button type="button" className="vouch-link" onClick={() => setView("buddy")}>Submit proof →</button>
                </section>
              )}
              {goalCard}
              {recap}
            </div>
          </div>
        )}

        {view === "routine" && (
          <div className="cols">
            {routineList}
            <div className="stack">
              {composer}
              <ScanCard
                token={user.token}
                language={language}
                onRoutine={(days) => setRoutinesByWeek((prev) => ({ ...prev, [selectedWeekId]: days }))}
              />
              {goalCard}
            </div>
          </div>
        )}

        {view === "sports" && (
          <div className="sports">
            <RecapPost
              key={selectedWeekId}
              token={user.token}
              facts={{
                language: findLanguage(language)?.label ?? "English",
                days: new Set(weekLogs.map((l) => l.dayName)).size,
                goal: weeklyGoal,
                minutes: totalWeekMinutes,
                sports: [...new Set(weekLogs.map((l) => SPORT_META[l.sport].label))],
                vouched: weekLogs.filter((l) => l.vouched).length,
                missed: missedDays,
              }}
            />
            {sportStats.map((st) => (
              <section key={st.sport} className="vouch-card vouch-box">
                <div className="row">
                  <h2 className="vouch-h2">{SPORT_META[st.sport].emoji} {SPORT_META[st.sport].label}</h2>
                  <span className="tag">{st.weekStreak}w streak</span>
                </div>
                <p className="vouch-muted">{SPORT_META[st.sport].quirk}</p>
                <div className="cols even" style={{ marginTop: 14 }}>
                  <div><div className="vouch-muted">This week</div><div className="big">{formatDuration(st.weekMinutes)}</div><div className="vouch-muted">{st.weekDays} days</div></div>
                  <div><div className="vouch-muted">All time</div><div className="big">{formatDuration(st.totalMinutes)}</div><div className="vouch-muted">{st.totalDays} days</div></div>
                </div>
              </section>
            ))}
          </div>
        )}

        {view === "buddy" && (
          <div className="cols even">
            <div className="stack">
              <section className="vouch-card vouch-box">
                <h2 className="vouch-h2">Your buddies</h2>
                <form
                  className="wrap"
                  style={{ flexWrap: "nowrap" }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    buddyAction("request", buddyHandle);
                  }}
                >
                  <input className="vouch-input" aria-label="Buddy handle" placeholder="Their handle" value={buddyHandle} onChange={(e) => setBuddyHandle(e.target.value)} />
                  <button type="submit" className="vouch-btn-red vouch-pill">Add</button>
                </form>
                {buddyStatus && <div className="vouch-muted" style={{ marginTop: 8 }}>{buddyStatus}</div>}
                {requests.map((r) => (
                  <div key={r.handle} className="item">
                    <div><strong>{r.name}</strong> <span className="vouch-muted">wants to be buddies</span></div>
                    <div className="wrap">
                      <button type="button" className="vouch-btn-red vouch-pill" onClick={() => buddyAction("accept", r.handle)}>Accept</button>
                      <button type="button" className="vouch-link" onClick={() => buddyAction("decline", r.handle)}>Decline</button>
                    </div>
                  </div>
                ))}
                {buddies.map((b) => (
                  <div key={b.handle} className="item">
                    <div><strong>{b.name}</strong> <span className="vouch-muted">@{b.handle}</span></div>
                    <div className="wrap">
                      <button type="button" className="vouch-pill" onClick={() => loadBuddy(b.handle)}>Open feed</button>
                      <button type="button" className="vouch-link" onClick={() => buddyAction("remove", b.handle)}>Remove</button>
                    </div>
                  </div>
                ))}
                <p className="vouch-muted" style={{ marginTop: 8 }}>Your handle is @{user.handle}.</p>
              </section>

              <section className="vouch-card vouch-box">
                <h2 className="vouch-h2">Your dare</h2>
                {!activeDare ? (
                  <p className="vouch-muted">No dares yet. Ask your buddy to send one.</p>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    <div className="row">
                      <strong>{activeDare.title}</strong>
                      <span className={`tag${activeDare.status === "completed" ? " on" : ""}`}>{activeDare.status}</span>
                    </div>
                    <div className="vouch-muted">{activeDare.description}</div>
                    {activeDare.status === "active" && <DareProof token={user.token} language={language} onDone={setActiveDare} />}
                    {activeDare.proof && (
                      <div className="vouch-note" dir="auto">
                        &ldquo;{activeDare.proof}&rdquo;
                        {typeof activeDare.proofScore === "number" && (
                          <div className="vouch-muted">Prism: {Math.round(activeDare.proofScore * 100)}% sounds complete</div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            <section className="vouch-card vouch-box">
              {!buddyProfile ? (
                <>
                  <h2 className="vouch-h2">Buddy feed</h2>
                  <p className="vouch-muted">Connect to a buddy to vouch for their workouts and send dares.</p>
                </>
              ) : (
                <>
                  <h2 className="vouch-h2">{buddyProfile.name}&apos;s feed</h2>
                  <form className="wrap" style={{ flexWrap: "nowrap", marginBottom: 12 }} onSubmit={sendDareToBuddy}>
                    <input className="vouch-input" aria-label="Dare" placeholder="Dare them, e.g. 50 squats" value={customDareTitle} onChange={(e) => setCustomDareTitle(e.target.value)} />
                    <button type="submit" className="vouch-pill">Send</button>
                  </form>
                  {buddyDare && (
                    <div className="vouch-note" style={{ marginBottom: 12 }}>
                      <strong>{buddyDare.title}</strong> · {buddyDare.status}
                      {buddyDare.proof && <div dir="auto">&ldquo;{buddyDare.proof}&rdquo;</div>}
                      {typeof buddyDare.proofScore === "number" && (
                        <div className="vouch-muted">Prism: {Math.round(buddyDare.proofScore * 100)}% sounds complete</div>
                      )}
                    </div>
                  )}
                  {buddyLogs.length === 0 && <p className="vouch-muted">No workouts yet. Send a dare to get them moving.</p>}
                  {buddyLogs.slice(0, 8).map((log) => (
                    <div key={log.id} className="logrow">
                      <div className="item">
                        <div>
                          <strong>{SPORT_META[log.sport]?.emoji} {SPORT_META[log.sport]?.label} · {log.duration_minutes}m</strong>
                          <div className="vouch-muted">{log.dayName} · {log.details?.summary}</div>
                        </div>
                        <button
                          type="button"
                          className={`vouch-pill${log.vouched ? "" : " vouch-btn-red"}`}
                          disabled={log.vouched || buddyProofs[log.id]?.status !== "passed"}
                          onClick={() => vouchBuddyLog(log.id)}
                        >
                          {log.vouched ? "✓ Vouched" : buddyProofs[log.id]?.status === "passed" ? "Vouch" : "No proof yet"}
                        </button>
                      </div>
                      {buddyProofs[log.id]?.status === "passed" && (
                        <div className="proof">
                          <PhotoViewer token={user.token} url={`/api/photos?handle=${buddyProfile.handle}&logId=${log.id}`} />
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </section>
          </div>
        )}

        {view === "duo" && <DuoView token={user.token} me={user.handle} buddies={buddies} />}
        {view === "finder" && <FinderView token={user.token} buddies={buddies} />}

        {view === "journal" && (
          <section className="vouch-card vouch-box" style={{ maxWidth: 720 }}>
            <h2 className="vouch-h2">How did it feel?</h2>
            <p className="vouch-muted" style={{ marginBottom: 12 }}>
              Talk for up to 30 seconds. Sarvam Dictate writes it up. Buddies don&apos;t see these.
            </p>
            <DictateButton
              token={user.token}
              language={language}
              label="Record a note"
              onText={(t) =>
                setNotes((prev) => [{ id: Date.now().toString(), text: t, createdAt: new Date().toISOString() }, ...prev].slice(0, 100))
              }
            />
            <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
              {notes.map((n) => (
                <div key={n.id} className="vouch-note">
                  <div className="vouch-muted">{new Date(n.createdAt).toLocaleString()}</div>
                  <div dir="auto">{n.text}</div>
                  <button type="button" className="vouch-link" onClick={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))}>
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}