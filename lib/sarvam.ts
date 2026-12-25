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

const SYSTEM_PROMPTS: Record<VoiceMode, string> = {
  routine: `You are Vouch's fitness routine parser. Convert the user's spoken goal (possibly code-mixed English/Hindi) into a strict 7-day JSON schedule.
Allowed sports: "gym", "running", "cycling", "swimming". Use null for rest days.
Return ONLY valid JSON with no markdown, matching this exact shape:
{
  "days": [
    { "day": "Monday", "sport": "gym", "session_name": "Full Body", "minutes": 45, "is_rest_day": false }
  ]
}
Include all 7 days from Monday to Sunday.`,

  log: `You are Vouch's daily workout log parser. Convert the user's spoken workout log (possibly code-mixed English/Hindi like "Aaj 45 minute gym, 3 sets bench press 60 kg") into strict JSON.
Allowed sports: "gym", "running", "cycling", "swimming".
Return ONLY valid JSON with no markdown, matching this exact shape:
{
  "sport": "gym",
  "duration_minutes": 45,
  "details": { "summary": "3 sets bench press 60 kg", "sets_or_distance": "3 sets x 60 kg" },
  "confidence": 0.95
}`
};

// Step 1: Saaras Speech-to-Text
export async function transcribeAudio(audioBlob: Blob): Promise<string> {
  const formData = new FormData();
  formData.append("file", audioBlob, "recording.webm");
  formData.append("model", "saaras:v4");
  formData.append("language_code", "unknown");

  const res = await fetch(`${SARVAM_BASE}/speech-to-text`, {
    method: "POST",
    headers: { "api-subscription-key": SARVAM_API_KEY },
    body: formData,
  });

  if (!res.ok) throw new Error(`Saaras STT failed: ${await res.text()}`);
  const data = await res.json();
  console.log("SAARAS TRANSCRIPT:", data.transcript);
  return data.transcript;
}

// Step 2: Sarvam 105B JSON Parser (with 2 retries)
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
    // Always try final content first; only fall back to reasoning_content if it actually contains JSON braces
    const contentText = message?.content?.trim() || "";
    const reasoningText = message?.reasoning_content?.trim() || "";
    const candidate = contentText.includes("{") ? contentText : reasoningText;

    // Strip markdown fences and extract the JSON object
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