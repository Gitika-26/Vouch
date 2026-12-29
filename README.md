<div align="center">

<img src="public/vouch-logo.png" alt="Vouch logo" width="110" />

# Vouch

### Say your workout. Prove it. A friend vouches that you showed up.

A voice-first fitness accountability web app, built on **Sarvam AI**, for resolutions that should outlast January.

[![Live app](https://img.shields.io/badge/Live_app-open-111111?style=for-the-badge&logo=vercel)](https://vouch-rust-eight.vercel.app/)
![Sarvam products](https://img.shields.io/badge/Sarvam_products-11-111111?style=for-the-badge)
![Agents](https://img.shields.io/badge/AI_agents-2-111111?style=for-the-badge)

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-000000?logo=typescript)
![Upstash](https://img.shields.io/badge/Upstash-Redis-000000?logo=upstash)
![Vercel](https://img.shields.io/badge/Hosted_on-Vercel-000000?logo=vercel)

**Demo video:** https://youtu.be/KNDO4fX5CfY **Built for:** Sarvam Year-End Hackathon 2026

<img src="docs/screenshots/home.png" alt="Vouch home screen" width="900" />

<sub>Screenshots use sample accounts and sample data.</sub>

</div>

---

## Contents

[The problem](#the-problem) · [How it works](#how-it-works) · [Agents](#the-agents) · [Features](#features) · [Sarvam products](#sarvam-at-the-heart-of-vouch) · [Try it](#try-it-in-5-minutes) · [Run it](#run-it-locally) · [Deploy on Vercel](#deploy-on-vercel)

## The problem

Fitness resolutions fade when nobody is watching. Most trackers expect you to type, in English, into many small fields, and nobody checks whether you really went.

| Problem | How Vouch answers it |
| --- | --- |
| Logging is tedious | Speak one sentence in your own language |
| Nobody is watching | A real friend has to vouch for you |
| It is easy to cheat | Before, break and after photos are checked by AI first |
| Some days you want to skip | Your own voice and a live coach talk you into 10 minutes |
| Training alone is hard | Duo sessions and a buddy finder |
| Plans get forgotten | A weekly routine you can speak, type or scan |

## How it works

```mermaid
flowchart TD
    A([Plan your week]) --> B{Feel like it?}
    B -- Yes --> C([Train])
    B -- No --> S([Hear yourself<br/>and talk to the coach])
    S -- Just 10 minutes --> C
    C --> D([Say what you did])
    D --> E([Add 3 photos])
    E --> F{AI check}
    F -- Fails --> E
    F -- Passes --> G([Buddy vouches])
    G --> H([Streak and recap post])
    H --> A
```

### Architecture

```mermaid
flowchart TB
    U["Browser<br/>Next.js and React"]
    subgraph V["Vercel"]
        API["API routes<br/>signed sessions and rate limits"]
    end
    R[("Upstash Redis<br/>accounts, logs, photos")]
    subgraph S["Sarvam AI"]
        M["Speech, language and vision models"]
        W["Cowork agent<br/>vouch-recap-writer"]
        VA["Voice Agent<br/>Vouch Coach"]
    end
    U <-->|HTTPS| API
    API <--> R
    API --> M
    API --> W
    API -->|signed link| VA
    U <-.->|live audio over WebSocket| VA
```

Your Sarvam keys stay on the server. For a live call, the server fetches a short-lived signed link and the browser streams audio straight to Sarvam.

## The agents

| | **Vouch Coach** | **vouch-recap-writer** |
| --- | --- | --- |
| **Built with** | Sarvam Voice Agents | Sarvam Cowork (Managed Agents) |
| **You use it** | When you press **Talk it out** | When you press **Make my recap post** |
| **It gets** | Your name, your reason, days completed, today's plan | The week's numbers, sports, missed days, language |
| **It does** | Talks with you and offers a 10-minute version | Writes a short, honest post you can edit and share |
| **Set up in** | The Sarvam dashboard | Code: [`lib/cowork.ts`](lib/cowork.ts) |

### A bad day, step by step

```mermaid
sequenceDiagram
    actor You
    participant App as Vouch
    participant Sarvam
    You->>App: "I don't feel like it today"
    App->>Sarvam: Sarvam 105B writes a short message
    App->>Sarvam: Content Studio speaks it in your cloned voice
    Sarvam-->>You: You hear yourself
    You->>App: Talk it out
    App->>Sarvam: Voice Agents starts a live call
    Sarvam-->>You: "What is stopping you?"
    You->>App: I did 10 minutes
    App-->>You: Logged, ready for photo proof
```

## Features

| Feature | Where | What you use it for |
| --- | --- | --- |
| Voice logging | Home | Record a workout by saying it |
| Weekly routine | Routine | Plan seven days by speaking, typing or scanning a chart |
| Photo proof | Home | Show a session really happened |
| Buddies and vouching | Buddy & Dares | Have a friend confirm your work |
| Dares | Buddy & Dares | Challenge each other |
| Duo sessions | Duo | Record training done together |
| Buddy finder | Find Buddies | Meet someone with the same goal |
| Voice journal | Journal | Keep notes on how sessions felt |
| Progress | Home and Streaks | Track your goal and streaks |
| Skip today? | Home | Get past the day you want to give up |
| Recap post | Streaks | Share your week |

### Log by voice

* Tap the mic and talk for up to 30 seconds, or type instead.
* Vouch picks out the sport, duration and details, and you confirm before saving.
* It shows what it heard, with an English translation for other languages.
* A short coach tip comes back, spoken aloud where the language supports it.
* Sports: **Gym, Running, Cycling and Swimming**.

### Plan your week

<img src="docs/screenshots/routine.png" alt="Weekly routine screen" width="800" />

* Describe the week in one go and get a 7-day plan.
* Or upload a JPG, PNG or PDF of a trainer's chart (under 4 MB).
* Edit any day. Days you have logged are marked **Done**.

### Prove it, then get vouched

<img src="docs/screenshots/proof.png" alt="Buddy and dares screen" width="800" />

```mermaid
flowchart LR
    P[Before, break and after photos] --> C{Gemma 4 check}
    C -- Rejected with a reason --> P
    C -- Passed --> B[Buddy views them] --> V((Vouch))
```

* Add a friend by handle. They accept or decline.
* **A buddy can vouch only after the AI check passes.** You cannot vouch for yourself.
* A photo used for one workout cannot be reused for another.
* **Dares:** send a challenge such as "50 squats". Your buddy types or says what they did, and Sarvam Prism scores the account.

### Train together

* **Duo:** choose a buddy, sport and duration, upload three photos of you both, and your partner confirms.
* **Find Buddies:** join with your city, sport, preferred time and goal. Matches are ordered by city, then sport, then time. It is opt-in, for people 18 or over (self-declared).

<img src="docs/screenshots/duo.png" alt="Buddy finder screen" width="800" />

### Skip today?

<img src="docs/screenshots/skip.png" alt="Skip today panel on the home screen" width="800" />

* Record once, in about 10 seconds, why you started.
* **Hear myself:** your reason, days so far and today's plan come back in your own cloned voice.
* **Talk it out:** a live call with the Vouch Coach.
* **Just 10 minutes?** Log the smaller version. Delete your recording at any time.

### Streaks and recap post

<img src="doc/screenshots/streaks.png" alt="Streaks screen with recap post" width="800" />

* A weekly goal from your routine, adjustable from 1 to 7 days.
* Consecutive-week streaks for each sport, with weekly and all-time minutes.
* **Make my recap post:** the Cowork agent writes it. Edit it, copy it or open it on X.

### Voice journal

* Record how a session felt and get a clean written note with filler words removed.
* Buddies are not shown your notes. Delete any note at any time.

## Sarvam at the heart of Vouch

| # | Sarvam product | Model | Endpoint | What it does |
| --- | --- | --- | --- | --- |
| 1 | Saaras | `saaras:v4` | `/speech-to-text` | Speech to text with language auto-detect |
| 2 | Mayura and Sarvam-Translate | `mayura:v1`, `sarvam-translate:v1` | `/translate` | Translation for parsing and coach replies |
| 3 | Sarvam 105B | `sarvam-105b` | `/v1/chat/completions` | Workout and routine parsing, coach tips |
| 4 | Bulbul | `bulbul:v3` | `/text-to-speech` | Spoken coach |
| 5 | Document AI | Sarvam Vision | `/doc-ai/v1/job/parse` | Reads workout charts |
| 6 | Sarvam Prism | `sarvam-prism` | `/v2/systemone` | Scores dare proof |
| 7 | Dictate | Dictate API | `/v2/dictate` | Journal notes and spoken dare proof |
| 8 | Token Factory | Gemma 4 31B (Google's model, served by Sarvam) | `/v2/chat/completions` | Checks workout photos |
| 9 | Content Studio | Instant voice cloning | `/voices/clone` | Speaks your pep talk in your own voice |
| 10 | Voice Agents | `@sarvam/voice-agents-sdk` | Signed WebSocket | Live coach when you want to skip |
| 11 | Cowork | Managed Agents, `@sarvam/managed-agents` | Agents API | Writes your weekly recap post |

### Pipelines

```text
Voice log:   voice -> Saaras -> translate -> Sarvam 105B -> log + coach tip -> Bulbul
Chart scan:  photo/PDF -> Document AI -> Sarvam 105B -> editable 7-day plan
Photo proof: 3 photos -> Gemma 4 check -> buddy vouches
Dare:        type or Dictate -> Sarvam Prism score -> buddy sees it
Skip today:  your reason -> Saaras -> Sarvam 105B -> cloned voice -> live coach -> 10 minutes
```

## Languages

* **Speech input:** English and 22 Indian languages, including code-mixed speech such as Hinglish: Assamese, Bengali, Bodo, Dogri, Gujarati, Hindi, Kannada, Kashmiri, Konkani, Maithili, Malayalam, Manipuri, Marathi, Nepali, Odia, Punjabi, Sanskrit, Santali, Sindhi, Tamil, Telugu and Urdu.
* **Spoken coach replies:** English, Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi and Odia.
* **Other languages:** the coach replies in text.
* **Cloned voice:** English, Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi, Odia and Assamese.

## Try it in 5 minutes

You need two accounts: yours, and a buddy in a private window.

1. **Create both accounts** with a name, a handle and a 4 to 8 digit PIN.
2. **Become buddies.** Under **Buddy & Dares**, enter the other handle and press **Add**. Accept the request in the second account.
3. **Log a workout.** On **Home**, tap the mic and say "Aaj 45 minute gym, bench press 60 kg". Press **Save**, then **Hear** for your coach.
4. **Add photo proof.** Under the saved workout, press **Add photo proof**, upload three photos and press **Check my photos**.
5. **Get vouched.** In the buddy account, press **Open feed**, view the photos and press **Vouch**.
6. **Send a dare** from the buddy account. Complete it from yours by typing or saying what you did.
7. **Build a week** under **Routine** by speaking it, or by uploading a photo of a workout chart.
8. **Try to skip.** On **Home**, press **I don't feel like it today**, record why you started, then press **Hear myself**.
9. **Call the coach** with **Talk it out**.
10. **Make a recap post** under **Streaks**.



## Safety and privacy

* PINs are stored as salted `scrypt` hashes.
* Data requests need a signed session token.
* Workouts and proof photos are visible only to you and accepted buddies.
* Solo proof photos expire after 14 days, duo sessions and their photos after 60.
* The Sarvam keys stay on the server.
* Voice cloning needs a consent tick. Your recording is stored until you delete it.
* The recap agent is not sent your name, notes or photos.

| Limit per user, per hour | |
| --- | --- |
| Voice logs | 40 |
| Cloned-voice plays | 10 |
| Coach calls (3 minutes each at most) | 6 |
| Recap posts | 8 |
| Chart scans | 10 |

## Honest limits

* AI cannot prove a photo is genuine. It catches obvious problems, and your buddy makes the final call.
* The dare score judges what you **say** you did, not the exercise itself. If scoring is unavailable, the dare is accepted without a score.
* "Group" is a preference in the finder. There are no group rooms yet.
* Voice clips are limited to 30 seconds.

## Run it locally

You need Node.js 20.9 or newer, a Sarvam API key and an Upstash Redis database.

```bash
git clone https://github.com/Gitika-26/Vouch.git
cd Vouch
npm install
```

Create `.env.local` (never commit it):

```
SARVAM_API_KEY=your_sarvam_key
KV_REST_API_URL=your_upstash_rest_url
KV_REST_API_TOKEN=your_upstash_rest_token
SESSION_SECRET=any_long_random_string

# Live coach, from your Voice Agents dashboard
SARVAM_ORG_ID=
SARVAM_WORKSPACE_ID=
SARVAM_APP_ID=

# Only if these products need their own keys
SARVAM_AGENT_KEY=
SARVAM_COWORK_KEY=
```

```bash
npm run dev
```

Open http://localhost:3000. The microphone works on `localhost` and on HTTPS.

### Set up the Vouch Coach

1. In Sarvam **Voice Agents**, create an agent from scratch.
2. Add the variables `user_name`, `reason`, `streak_days` and `today_task`.
3. Write a greeting and instructions that use them: ask what is stopping the person, offer 10 minutes, never shame them, and tell them to rest if they are hurt or ill.
4. Test and **commit** the agent.
5. Put its org, workspace and agent IDs in the variables above.

The recap agent needs no setup: the app creates it on first use.

## Deploy on Vercel

The live app runs on [Vercel](https://vouch-rust-eight.vercel.app).

1. Push the repository to GitHub.
2. In Vercel choose **Add New → Project** and import it. Next.js is detected automatically.
3. Connect an **Upstash Redis** database from the **Storage** tab, which adds the two `KV_` variables.
4. Add the other variables under **Settings → Environment Variables**.
5. Press **Deploy**. Later pushes to `main` deploy on their own.

Tip: under **Settings → Functions**, pick the region closest to your database to reduce delay. Redeploy after changing any variable.

## Code map

| Path | What is in it |
| --- | --- |
| [`app/page.tsx`](app/page.tsx) | Main screens |
| [`app/components/`](app/components) | Photo upload, duo, finder, chart scan, dictation and dare proof |
| [`app/api/`](app/api) | Server routes |
| [`lib/sarvam.ts`](lib/sarvam.ts) | Saaras, translation, Sarvam 105B, Bulbul |
| [`lib/sarvam-extra.ts`](lib/sarvam-extra.ts) | Document AI, Prism, Dictate |
| [`lib/vision.ts`](lib/vision.ts) | Photo check |
| [`lib/sarvam-voice.ts`](lib/sarvam-voice.ts) | Voice cloning and the pep talk |
| [`app/api/coach/`](app/api/coach) | Signed link for the voice coach |
| [`lib/cowork.ts`](lib/cowork.ts) | The Cowork agent that writes the recap post |
| [`lib/social.ts`](lib/social.ts) | Buddies, vouches and dares |

**Stack:** Next.js, React, TypeScript and Upstash Redis.

## What's next

* Group rooms and group dares
* A social feed with followers and public streaks
* Lap-by-lap guided sessions with music
* Reminders when a buddy has not logged