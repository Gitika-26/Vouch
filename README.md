# Vouch

**Say your workout in your own language. Prove it with photos. A friend vouches that you showed up.**

Vouch is a voice-first fitness accountability web app for people who want their New Year fitness resolution to last past January. It is built on Sarvam AI.

| | |
| --- | --- |
| **Live app** | https://vouch-rust-eight.vercel.app/ |
| **Demo video** | Coming soon |
| **Built for** | Sarvam Year-End Hackathon 2026 |

---

## The problem

Fitness resolutions fade when nobody is watching. Most trackers expect you to type, in English, into many small fields, and nobody checks whether you really went.

| Problem | How Vouch answers it |
| --- | --- |
| Logging is tedious | Speak one sentence in your own language |
| Nobody is watching | A real friend has to vouch for you |
| It is easy to cheat | Before, break and after photos are checked by AI first |
| Training alone is hard | Duo sessions and a buddy finder |
| Plans get forgotten | A weekly routine you can speak, type or scan |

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

## Features

### 1. Voice logging (Home)

* Tap the mic and talk for up to 30 seconds, or type instead.
* Vouch picks out the sport, duration and details.
* You choose the day and confirm before anything is saved.
* The app shows what it heard, with an English translation when you spoke another language.
* A short coach tip comes back, spoken aloud where the language supports it.
* Sports: **Gym, Running, Cycling and Swimming**.

### 2. Weekly routine (Routine)

* Describe your whole week in one go and get a 7-day plan.
* Or upload a JPG, PNG or PDF of a trainer's chart (under 4 MB).
* Edit any day: sport, session name, minutes or rest day.
* Days you have logged are marked **Done**.
* Today's plan also appears on Home.

### 3. Photo proof

* Upload three photos for a workout: **before**, **during a break** and **after**.
* AI checks that they look like one real session. If not, it gives a reason and you upload again.
* Screenshots, unrelated pictures and repeated shots are meant to be rejected.
* A photo already used for one workout cannot be reused for another.
* **A buddy can vouch only after the AI check passes.**

### 4. Buddies and vouching (Buddy & Dares)

* Add a friend by handle. They accept or decline.
* Open a buddy's feed to see their workouts and proof photos.
* Vouch with one tap. Your name appears on their workout.
* You cannot vouch for yourself.
* Remove a buddy at any time.

### 5. Dares

* Send a buddy a challenge such as "50 squats".
* They type or say what they did.
* AI scores how complete the account sounds. A clearly unfinished one is rejected.
* The sender sees the note and the score.

### 6. Duo sessions (Duo)

For two people who train together.

* Choose your buddy, the sport and the duration.
* Upload before, break and after photos of you both.
* AI checks that two people appear.
* Your partner confirms or declines.
* Confirmed sessions are counted in a section of their own.

### 7. Buddy finder (Find Buddies)

* Join with a card showing your city, sport, preferred time, a one-line goal and whether you want a duo or a group.
* Matches are ordered by city first, then sport, then time.
* Send a buddy request straight from a card.
* Opt-in, for people aged 18 or over (self-declared). Remove your card whenever you like.

### 8. Voice journal (Journal)

* Record how a session felt, up to 30 seconds.
* Get a clean written note with filler words removed.
* Buddies are not shown your notes. Delete any note at any time.

### 9. Progress

* **Weekly goal:** set from your routine, adjustable from 1 to 7 days.
* **Streaks:** consecutive weeks for each sport, with weekly and all-time minutes.
* **Weekly recap:** total time, top sport, best streak and vouches, ready to copy and share.
* **Weeks:** switch between this week and earlier ones.

### 10. Skip today? (Home)

For the day you do not feel like training.

* Record once, in about 10 seconds, why you started.
* **Hear myself:** Sarvam 105B writes a short message from your reason, your days so far and today's plan. Content Studio voice cloning speaks it in your own voice.
* **Talk it out:** a live voice coach, built on Sarvam Voice Agents, asks what is stopping you. It appears when the coach is set up.
* **Just 10 minutes?** Log a 10-minute version, then add photo proof as usual.
* Delete your recording at any time.

### 11. Recap post (Streaks)

* Press **Make my recap post**. A Sarvam Cowork agent (Managed Agents) writes a short post from the week on screen.
* It gets only the week's numbers, sports, missed days and language: no name, notes or photos.
* Edit it, copy it or open it on X.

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

### Flows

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

## Safety and privacy

* PINs are stored as salted `scrypt` hashes.
* Data requests need a signed session token.
* Sign-in attempts and AI features are rate-limited.
* Workouts and proof photos are visible only to you and accepted buddies.
* Solo proof photos expire after 14 days, duo sessions and their photos after 60.
* The Sarvam API key stays on the server.
* Voice cloning needs a consent tick. Your recording is stored until you delete it.

## Honest limits

* AI cannot prove a photo is genuine. It catches obvious problems, and your buddy makes the final call.
* The dare score judges what you **say** you did, not the exercise itself. If the scoring service is unavailable, the dare is accepted without a score.
* "Group" is a preference in the finder. There are no group rooms yet.
* Voice clips are limited to 30 seconds.
* Coach calls end after 3 minutes.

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
# Optional, for the live coach (from your Voice Agents dashboard)
SARVAM_ORG_ID=
SARVAM_WORKSPACE_ID=
SARVAM_APP_ID=
# Only if these products need their own keys
SARVAM_AGENT_KEY=
SARVAM_COWORK_KEY=
```

Then run `npm run dev` and open http://localhost:3000.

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