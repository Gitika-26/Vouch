/* Content Studio instant voice cloning, plus the short message it speaks. */
const KEY = process.env.SARVAM_API_KEY!;
const BASE = "https://api.sarvam.ai";

/** Languages the voice cloning API can speak. */
export const CLONE_LANGUAGES: Record<string, string> = {
  "en-IN": "English", "hi-IN": "Hindi", "bn-IN": "Bengali", "ta-IN": "Tamil",
  "te-IN": "Telugu", "kn-IN": "Kannada", "ml-IN": "Malayalam", "mr-IN": "Marathi",
  "gu-IN": "Gujarati", "pa-IN": "Punjabi", "od-IN": "Odia", "as-IN": "Assamese",
};

export async function writePepTalk(why: string, days: number, task: string, languageCode: string): Promise<string> {
  const res = await fetch(`${BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": KEY },
    body: JSON.stringify({
      model: "sarvam-105b",
      temperature: 0.6,
      max_tokens: 2048,
      reasoning_effort: "low",
      messages: [
        {
          role: "system",
          content: `Someone wants to skip their workout. Write what they will hear in their own voice, in ${CLONE_LANGUAGES[languageCode]}. Speak as "I". Use their own reason, mention the number of days only if it is above 0, and end by suggesting just 10 minutes today. At most 3 short sentences and 280 characters. Never shame them. If they mention pain or illness, say that rest is fine. Plain text only, no quotes.`,
        },
        { role: "user", content: JSON.stringify({ myReason: why, daysCompletedSoFar: days, todaysPlan: task }) },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Pep talk failed: ${await res.text()}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Pep talk came back empty");
  return text.slice(0, 450);
}

/** Speaks `text` in the voice of the reference clip. Returns base64 WAV. */
export async function cloneVoice(refWav: Buffer, refText: string, text: string, languageCode: string): Promise<string> {
  const form = new FormData();
  form.append("ref_audio", new Blob([new Uint8Array(refWav)], { type: "audio/wav" }), "why.wav");
  if (refText) form.append("ref_text", refText.slice(0, 500));
  form.append("text", text);
  form.append("language_code", languageCode);
  form.append("output_audio_codec", "wav");
  const res = await fetch(`${BASE}/voices/clone`, {
    method: "POST",
    headers: { "api-subscription-key": KEY },
    body: form,
  });
  if (!res.ok) throw new Error(`Voice clone failed: ${await res.text()}`);
  const data = await res.json();
  if (!data.audio) throw new Error("Voice clone returned no audio");
  return data.audio;
}
