# Vouch.

**Voice-first multilingual fitness tracking & buddy accountability — powered by a 4-model Sarvam AI pipeline.**

Log workouts or build a full 7-day routine by simply speaking in any of **10 Indian languages** (plus code-mixed speech like Hinglish or Tanglish). Vouch transcribes, translates, parses your workout into structured data, generates a personalized coaching tip in your language, and speaks it back to you.

---

## Features

* **10 Indian Languages + Auto-Detect** — Supports English (`en-IN`), Hindi (`hi-IN`), Bengali (`bn-IN`), Tamil (`ta-IN`), Telugu (`te-IN`), Kannada (`kn-IN`), Malayalam (`ml-IN`), Marathi (`mr-IN`), Gujarati (`gu-IN`), and Punjabi (`pa-IN`), plus automatic language detection.
* **Voice-to-Log & Voice-to-Routine** — Speak naturally to log a daily workout or generate a structured Monday–Sunday routine across Gym, Running, Cycling, and Swimming.
* **Inline Routine Editing** — Edit any day's sport, session name, duration, or rest-day status inline with instant sync to the Weekly Goal Tracker.
* **Weekly Goal Tracker & Sport Streaks** — Track weekly progress with adjustable day targets, per-sport time metrics, and multi-week streak counters.
* **Shareable Weekly Recap Card** — Dark red & white highlight summary showing total time, top sport, best streak, and vouched count with one-click copy.
* **Buddy Accountability & Dares** — Connect with friends by handle, vouch their workouts, and send live dares.
* **Handle + PIN Auth & Cloud Sync** — Simple low-friction Handle + 4-digit PIN authentication with automatic cloud persistence via Upstash Redis.

---

## Sarvam AI 4-Model Pipeline

Every voice or text request flows through **`app/api/voice/route.ts`** and **`lib/sarvam.ts`**, chaining **4 Sarvam AI models**:

| Step | Model | Endpoint | Purpose |
| :--- | :--- | :--- | :--- |
| **1. Speech-to-Text** | `saaras:v4` | `/speech-to-text` | Transcribes recorded voice in any of the 10 Indian languages or auto-detects (`language_code: "unknown"`), including code-mixed speech. |
| **2. Translation** | `mayura:v1` | `/translate` | Translates non-English transcripts to English (`en-IN`) for clean, consistent downstream parsing. |
| **3. Structured Parsing** | `sarvam-105b` | `/v1/chat/completions` | Converts the transcript into strict JSON for either a workout log or a 7-day routine (with retry logic). |
| **4. Coach Tip Generation** | `sarvam-105b` | `/v1/chat/completions` | Generates a short, encouraging coaching tip in the user's chosen or detected Indian language. |
| **5. Text-to-Speech** | `bulbul:v2` | `/text-to-speech` | Synthesizes the coaching tip into spoken WAV audio (speaker: `anushka`) played directly via the **Hear Coach** button. |

```text
Voice Input (10 Indian Languages / Auto-Detect)
  → saaras:v4 (STT)
  → mayura:v1 (Translate to English)
  → sarvam-105b (Parse Workout / 7-Day Routine JSON)
  → sarvam-105b (Generate Motivational Coach Tip in User's Language)
  → bulbul:v2 (Speak Coach Tip Aloud)