# Vouch

**Say your workout in your own language. A friend vouches that you showed up.**

Vouch is a voice-first fitness accountability app for people who want their New Year fitness resolution to last past January. It is built on Sarvam AI.

| | |
| --- | --- |
| **Live app** | https://vouch-rust-eight.vercel.app/ |
| **Demo video** | Coming soon... |
| **Built for** | Sarvam Year-End Hackathon 2026 |

---

## The problem

Fitness resolutions fade when nobody is watching. Most trackers also expect you to type, in English, into many small fields.

Vouch fixes both:

* **Just talk.** "Aaj 45 minute gym, bench press 60 kg" becomes a structured log.
* **A real person checks in.** Only a buddy can vouch for your workout. You cannot vouch for yourself.

## Try it in 3 minutes

1. Open the live app and create an account with a handle and a PIN.
2. On **Home**, tap the mic and say what you trained. Save it, then press **Hear** for your coach.
3. On **Routine**, describe your week or upload a photo of a workout chart.
4. Create a second account in a private window. Under **Buddy & Dares**, connect to your first handle, vouch for the workout and send a dare.
5. Back in the first account, submit proof for the dare by typing or speaking.
6. On **Journal**, record a short note about how the session felt.

## Sarvam at the heart of Vouch

Every voice feature, the routine builder, the chart scanner and the dare check run on Sarvam.

| # | Sarvam product | Model | Endpoint | What it does in Vouch |
| --- | --- | --- | --- | --- |
| 1 | Saaras (speech to text) | `saaras:v4` | `/speech-to-text` | Transcribes spoken workouts and routines, with language auto-detect |
| 2 | Mayura and Sarvam-Translate | `mayura:v1`, `sarvam-translate:v1` | `/translate` | Turns speech into English for parsing, and translates coach replies where needed |
| 3 | Sarvam 105B | `sarvam-105b` | `/v1/chat/completions` | Converts speech and chart text into structured logs and 7-day routines, and writes the coach tip |
| 4 | Bulbul (text to speech) | `bulbul:v3` | `/text-to-speech` | Speaks the coach tip aloud |
| 5 | Document AI | Sarvam Vision | `/doc-ai/v1/job/parse` | Reads a photo or PDF of a workout chart |
| 6 | Sarvam Prism | `sarvam-prism` | `/v2/systemone` | Scores whether your account of a dare sounds complete |
| 7 | Dictate | Dictate API | `/v2/dictate` | Cleans up spoken journal notes and dare proofs |
| 8 | Token Factory | Gemma 4 31B (Google's model, served by Sarvam) | `/v2/chat/completions` | Checks before, break and after workout photos |

### How a spoken workout flows

```text
Your voice
  -> Saaras v4            transcript + detected language
  -> Mayura / Translate   English (skipped if already English)
  -> Sarvam 105B          structured workout or routine
  -> Sarvam 105B          short coach tip
  -> Bulbul v3            spoken reply
```

### How a chart becomes a routine

```text
Photo or PDF -> Document AI (Sarvam Vision) -> Sarvam 105B -> editable 7-day plan
```

### How a dare is completed

```text
Type it, or say it (Dictate) -> Sarvam Prism scores it -> your buddy sees the note and score
```

## Proof, duos and finding buddies

* **Photo proof:** upload before, break and after photos. AI must pass them before a buddy can vouch. It catches obvious problems but cannot prove a photo is genuine; the buddy makes the final call.
* **Duo:** people who train together upload shared photos, and the partner confirms.
* **Find Buddies:** an opt-in card with city, sport and time, for people aged 18 or over (self-declared).
* **Privacy:** photos are visible only to you and accepted buddies. Solo proof photos expire after 14 days and duo photos after 60.

## Languages

* **Speech input:** 22 Indian languages and English, including code-mixed speech such as Hinglish.
  Assamese, Bengali, Bodo, Dogri, Gujarati, Hindi, Kannada, Kashmiri, Konkani, Maithili, Malayalam, Manipuri, Marathi, Nepali, Odia, Punjabi, Sanskrit, Santali, Sindhi, Tamil, Telugu, Urdu and English.
* **Spoken coach replies:** the 11 languages Bulbul v3 supports (English, Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi and Odia).
* **Other languages:** the coach replies in text.

## Features

* **Voice or text logging** across Gym, Running, Cycling and Swimming
* **Weekly routine** built by voice, text or chart scan, editable day by day
* **Weekly goal, sport streaks and a copyable recap**
* **Buddy feed** with one-tap vouching
* **Dares** with spoken or typed proof
* **Private voice journal** (buddies are not shown your notes)
* **Cloud sync** across sessions

## Safety and privacy

* PINs are stored as salted `scrypt` hashes.
* Every data request needs a signed session token.
* Sign-in attempts and Sarvam calls are rate-limited.
* Vouches and dares are stored separately, so autosave cannot overwrite them.
* The Sarvam API key stays on the server.

## Honest limits

* The Prism score judges what you **say** you did. It cannot verify the exercise itself. The buddy's vouch is the human check.
* Voice clips are limited to 30 seconds, and chart uploads to 4 MB.

## Run it locally

Needs Node.js 20.9 or newer, a Sarvam API key and an Upstash Redis database.

```bash
git clone https://github.com/Gitika-26/Vouch.git
cd Vouch
npm install
```

Create `.env.local`:

```
SARVAM_API_KEY=your_sarvam_key
KV_REST_API_URL=your_upstash_rest_url
KV_REST_API_TOKEN=your_upstash_rest_token
SESSION_SECRET=any_long_random_string
```

Then run `npm run dev` and open http://localhost:3000.

## Code map

| Path | What is in it |
| --- | --- |
| [`lib/sarvam.ts`](lib/sarvam.ts) | Saaras, translation, Sarvam 105B, Bulbul |
| [`lib/sarvam-extra.ts`](lib/sarvam-extra.ts) | Document AI, Prism, Dictate |
| [`lib/languages.ts`](lib/languages.ts) | Supported languages |
| [`app/api/`](app/api) | Voice, scan, proof, journal, buddy, sync and auth routes |
| [`app/page.tsx`](app/page.tsx) | The web app |

**Stack:** Next.js, React, TypeScript and Upstash Redis.


## What's next

* Group dares
* Reminders when a buddy has not logged