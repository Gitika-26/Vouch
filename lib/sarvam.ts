const SARVAM_API_KEY = process.env.SARVAM_API_KEY!;
const SARVAM_BASE = "https://api.sarvam.ai";

export type VoiceMode = "routine" | "log";

export interface RoutineDay {
  day: string;
  sport: "gym" | "running" | "cycling" | "swimming" | null;
  session_name: string;
  minutes: number;
  is_rest_day: boolean;
}

export interface ParsedLog {
  sport: "gym" | "running" | "cycling" | "swimming";
  duration_minutes: number;
  details: { summary: string; sets_or_distance?: string };
  confidence: number;
}

const LANGUAGE_NAMES: Record<string, string> = {
  "en-IN": "English",
  "hi-IN": "Hindi",
  "bn-IN": "Bengali",
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "mr-IN": "Marathi",
  "gu-IN": "Gujarati",
  "pa-IN": "Punjabi",
};

const SYSTEM_PROMPTS: Record<VoiceMode, string> = {
  routine: `You are Vouch's fitness routine parser. Convert the user's spoken goal (possibly code-mixed English or any Indian language) into a strict 7-day JSON schedule.
Allowed sports: "gym", "running", "cycling", "swimming". Use null for rest days.
Return ONLY valid JSON with no markdown, matching this exact shape:
{
  "days": [
    { "day": "Monday", "sport": "gym", "session_name": "Full Body", "minutes": 45, "is_rest_day": false }
  ]
}
Include all 7 days from Monday to Sunday.`,

  log: `You are Vouch's daily workout log parser. Convert the user's spoken workout log (possibly code-mixed English or any Indian language like "Aaj 45 minute gym, 3 sets bench press 60 kg") into strict JSON.
Allowed sports: "gym", "running", "cycling", "swimming".
Return ONLY valid JSON with no markdown, matching this exact shape:
{
  "sport": "gym",
  "duration_minutes": 45,
  "details": { "summary": "3 sets bench press 60 kg", "sets_or_distance": "3 sets x 60 kg" },
  "confidence": 0.95
}`,
};

// 1. Saaras v4 — Speech-to-Text (10 Indian languages + auto-detect)
export async function transcribeAudio(
  audioBlob: Blob,
  languageCode = "unknown"
): Promise<{ transcript: string; languageCode: string }> {
  const formData = new FormData();
  formData.append("file", audioBlob, "recording.webm");
  formData.append("model", "saaras:v4");
  formData.append("language_code", languageCode || "unknown");

  const res = await fetch(`${SARVAM_BASE}/speech-to-text`, {
    method: "POST",
    headers: { "api-subscription-key": SARVAM_API_KEY },
    body: formData,
  });

  if (!res.ok) throw new Error(`Saaras STT failed: ${await res.text()}`);
  const data = await res.json();
  console.log("SAARAS TRANSCRIPT:", data.transcript, "LANG:", data.language_code);
  return {
    transcript: data.transcript || "",
    languageCode: data.language_code || languageCode || "en-IN",
  };
}

// 2. Mayura — Translation (any Indian language -> English for rock-solid JSON parsing)
export async function translateToEnglish(
  text: string,
  sourceLanguageCode: string
): Promise<string> {
  if (!sourceLanguageCode || sourceLanguageCode === "en-IN" || sourceLanguageCode === "unknown") {
    return text;
  }
  try {
    const res = await fetch(`${SARVAM_BASE}/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": SARVAM_API_KEY,
      },
      body: JSON.stringify({
        input: text,
        source_language_code: sourceLanguageCode,
        target_language_code: "en-IN",
        model: "mayura:v1",
        mode: "formal",
      }),
    });
    if (!res.ok) {
      console.warn("Mayura translate fallback:", await res.text());
      return text;
    }
    const data = await res.json();
    console.log("MAYURA TRANSLATION:", data.translated_text);
    return data.translated_text || text;
  } catch {
    return text;
  }
}

// 3. Sarvam 105B — Structured JSON Parser (with 2 retries)
export async function parseWithSarvam<T>(mode: VoiceMode, transcript: string): Promise<T> {
  const systemPrompt = SYSTEM_PROMPTS[mode];

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${SARVAM_BASE}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": SARVAM_API_KEY,
      },
      body: JSON.stringify({
        model: "sarvam-105b",
        temperature: 0.1,
        max_tokens: 2048,
        reasoning_effort: "low",
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              systemPrompt +
              "\nOutput ONLY the valid JSON object. No thinking, no explanation, no markdown.",
          },
          { role: "user", content: transcript },
        ],
      }),
    });

    if (!res.ok) {
      if (attempt === 2) throw new Error(`Sarvam LLM failed: ${await res.text()}`);
      continue;
    }

    const data = await res.json();
    console.log("SARVAM FULL RESPONSE:", JSON.stringify(data));

    const message = data.choices?.[0]?.message;
    const contentText = message?.content?.trim() || "";
    const reasoningText = message?.reasoning_content?.trim() || "";
    const candidate = contentText.includes("{") ? contentText : reasoningText;

    const noFences = candidate.replace(/```json|```/g, "").trim();
    const start = noFences.indexOf("{");
    const end = noFences.lastIndexOf("}");
    const jsonString =
      start !== -1 && end !== -1 ? noFences.slice(start, end + 1) : "";

    if (jsonString) {
      try {
        return JSON.parse(jsonString) as T;
      } catch {
        // retry on next loop iteration
      }
    }

    if (attempt === 2) {
      throw new Error(`Failed to parse JSON. Model returned: ${candidate.slice(0, 200)}`);
    }
  }
  throw new Error("Unexpected parser exit");
}

// 4. Sarvam 105B — Motivational Coach Tip in the user's chosen Indian language
export async function generateCoachTip(
  mode: VoiceMode,
  parsed: unknown,
  targetLanguageCode = "en-IN"
): Promise<string> {
  const langName = LANGUAGE_NAMES[targetLanguageCode] || "English";
  try {
    const res = await fetch(`${SARVAM_BASE}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": SARVAM_API_KEY,
      },
      body: JSON.stringify({
        model: "sarvam-105b",
        temperature: 0.7,
        max_tokens: 180,
        messages: [
          {
            role: "system",
            content: `You are Vouch's playful, warm, hype-bestie fitness coach. Reply in ${langName} in 1 short sentence (max 22 words). Celebrate the user's ${mode} and give one tiny encouraging nudge. No markdown, no quotes.`,
          },
          { role: "user", content: JSON.stringify(parsed) },
        ],
      }),
    });
    if (!res.ok) return "";
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || "";
  } catch {
    return "";
  }
}

// 5. Bulbul — Text-to-Speech (speaks the coach tip back in the user's Indian language)
export async function synthesizeSpeech(
  text: string,
  targetLanguageCode = "en-IN"
): Promise<string | null> {
  try {
    const res = await fetch(`${SARVAM_BASE}/text-to-speech`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": SARVAM_API_KEY,
      },
      body: JSON.stringify({
        inputs: [text.slice(0, 450)],
        target_language_code: targetLanguageCode || "en-IN",
        speaker: "anushka",
        model: "bulbul:v2",
      }),
    });
    if (!res.ok) {
      console.warn("Bulbul TTS failed:", await res.text());
      return null;
    }
    const data = await res.json();
    return data.audios?.[0] || null; // base64 WAV audio
  } catch {
    return null;
  }
}