# Vouch.

**Voice-first multilingual fitness tracking & buddy accountability — powered by Sarvam AI.**

Log workouts or build a full 7-day routine by simply speaking in **22 Indian languages or English** (including code-mixed speech like Hinglish or Tanglish). Vouch transcribes, translates, parses your workout into structured data, generates a personalized coaching tip in your language, and speaks it back to you.

---

## Features

* **22 Indian Languages + English, with Auto-Detect** — Spoken coach replies in the 11 languages Bulbul supports; text replies in the rest.
* **Voice-to-Log & Voice-to-Routine** — Speak naturally to log a daily workout or generate a structured Monday–Sunday routine across Gym, Running, Cycling, and Swimming.
* **Inline Routine Editing** — Edit any day's sport, session name, duration, or rest-day status inline with instant sync to the Weekly Goal Tracker.
* **Weekly Goal Tracker & Sport Streaks** — Track weekly progress with adjustable day targets, per-sport time metrics, and multi-week streak counters.
* **Shareable Weekly Recap Card** — Dark red & white highlight summary showing total time, top sport, best streak, and vouched count with one-click copy.
* **Buddy Accountability & Dares** — Connect with friends by handle, vouch their workouts, and send live dares.
* **Handle + PIN Auth & Cloud Sync** — Signed sessions, salted PIN hashes and rate limits, persisted in Upstash Redis.

---

## How Vouch uses Sarvam

| Step | Model | Endpoint | Purpose |
| :--- | :--- | :--- | :--- |
| Speech to text | `saaras:v4` | `/speech-to-text` | Transcribes speech in 22 Indian languages or English, with auto-detect. |
| Translation | `mayura:v1`, `sarvam-translate:v1` | `/translate` | To English for parsing, and coach replies back into languages 105B is not asked to write directly. |
| Parsing and coaching | `sarvam-105b` | `/v1/chat/completions` | Structured workout or routine JSON, plus a short coach tip. |
| Text to speech | `bulbul:v3` | `/text-to-speech` | Speaks the coach tip. |
| Chart scanning | Sarvam Vision (Document AI) | `/doc-ai/v1/job/parse` | Turns a photo or PDF of a workout chart into a weekly routine. |
| Dare proof | `sarvam-prism` | `/v2/systemone` | Scores whether your account of a dare sounds complete. It does not verify the exercise itself. |
| Voice journal | Dictate | `/v2/dictate` | Turns spoken reflections into clean notes. |

Code: [`lib/sarvam.ts`](lib/sarvam.ts) and [`app/api/voice/route.ts`](app/api/voice/route.ts).

## Setup

Needs Node.js 20.9 or newer, a Sarvam API key and an Upstash Redis database.

1. `npm install`
2. Create `.env.local`:

   ```
   SARVAM_API_KEY=your_sarvam_key
   KV_REST_API_URL=your_upstash_rest_url
   KV_REST_API_TOKEN=your_upstash_rest_token
   SESSION_SECRET=any_long_random_string
   ```

3. `npm run dev`, then open http://localhost:3000
