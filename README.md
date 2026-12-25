# Vouch 🏋️‍♂️🔥

**Four sports, one streak. Built by speaking.**

Vouch is a voice-first fitness accountability web app designed for multi-sport athletes (Gym, Running, Cycling, and Swimming). Instead of tapping through tedious forms, users speak naturally in **English, Hindi, or code-mixed Hinglish**—Vouch transcribes their voice with **Sarvam AI's Saaras v4**, parses it into structured workout routines and logs using **Sarvam 105B**, and keeps streaks alive through buddy accountability and dare mechanics.

---

## ✨ Features

* **Voice-First Routine Builder** — Speak a weekly fitness goal (e.g., *"Gym three days, run twice, swim on Sunday"* or *"मंडे को स्विमिंग 30 मिनट्स और ट्यूसडे को जिम 40 मिनट्स"*) and automatically generate a structured 7-day Monday–Sunday schedule with protected rest days.
* **Hinglish & Code-Mixed Workout Logging** — Log completed sessions in seconds using natural voice or text (e.g., *"Aaj 45 minute gym, 3 sets bench press 60 kg"*).
* **Multi-Sport Tracking** — Color-coded sport badges and icons for **Gym**, **Running**, **Cycling**, and **Swimming**.
* **Weekly Streak Strip & Glowing Streak Counter** — Visual Mon–Sun tracker showing completed sessions, scheduled workouts, and recovery days.
* **Accountability Buddy System** — Toggle buddy verification (*"Vouch"*) on logged workouts to keep accountability social.
* **Borrow a Dare (Streak Recovery)** — Missed a workout? Borrow a quick recovery dare from your buddy (e.g., *50 Pushups*, *20-Min Brisk Walk*, *2-Minute Plank*) to save your streak instead of breaking it.
* **Client-Side Persistence** — Automatically saves routines, workout logs, streak counts, and active dares in `localStorage`.

---

## 🧠 Sarvam AI Integration

Vouch powers its entire voice-to-structure pipeline (`lib/sarvam.ts`) using **two Sarvam AI APIs**:

| Product | Model / Endpoint | Role in Vouch |
| :--- | :--- | :--- |
| **Saaras v4** (Speech-to-Text) | `saaras:v4` (`POST /speech-to-text`) | Transcribes browser-recorded audio (`recording.webm`) with automatic language detection (`language_code: "unknown"`) for English, Hindi, and Hinglish. |
| **Sarvam 105B** (LLM) | `sarvam-105b` (`POST /v1/chat/completions`) | Converts transcripts into strict JSON schemas for 7-day routines (`routine` mode) and workout logs (`log` mode), with `json_object` formatting, low reasoning effort, and retry logic. |

---

## 🛠️ Tech Stack

* **Framework:** Next.js (App Router) + TypeScript
* **AI / Voice:** Sarvam AI (`saaras:v4` & `sarvam-105b`)
* **State Persistence:** Browser `localStorage`
* **Audio Capture:** Web `MediaRecorder` API
* **Deployment:** Vercel (HTTPS enabled for mobile microphone access)

---

## 📁 Project Structure

```text
Vouch/
├── app/
│   ├── api/
│   │   └── voice/
│   │       └── route.ts     # API route handling audio/text -> Saaras -> Sarvam 105B
│   ├── page.tsx             # Main UI (Streak strip, Voice/Text input, Routine & Log cards, Buddy/Dare)
│   └── layout.tsx           # Root layout
├── lib/
│   └── sarvam.ts            # Sarvam AI STT & LLM integration + JSON parser
├── .gitignore               # Excludes node_modules, .next, .env.local
└── package.json
