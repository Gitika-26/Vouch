import { NextRequest, NextResponse } from "next/server";
import {
  transcribeAudio,
  translate,
  parseWithSarvam,
  generateCoachTip,
  synthesizeSpeech,
  VoiceMode,
} from "@/lib/sarvam";
import { allow } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const handle = sessionHandle(req);
    if (!handle) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }
    if (!(await allow(`voice:${handle}`, 40, 3600))) {
      return NextResponse.json({ error: "Hourly limit reached. Try again later." }, { status: 429 });
    }

    const formData = await req.formData();
    const mode = (formData.get("mode") as VoiceMode) || "routine";
    const language = (formData.get("language") as string) || "unknown"; // e.g. "hi-IN", "ta-IN", or "unknown" (auto-detect)
    const audio = formData.get("audio") as Blob | null;
    const textFallback = formData.get("text") as string | null;

    if (audio && audio.size > 2_000_000) {
      return NextResponse.json({ error: "Recording is too long. Keep it under 30 seconds." }, { status: 413 });
    }

    // 1. Saaras (Speech-to-Text + auto-detect)
    let transcript = textFallback?.trim().slice(0, 500) || "";
    let detectedLanguage = language;

    if (audio && audio.size > 0) {
      const stt = await transcribeAudio(audio, language);
      transcript = stt.transcript;
      detectedLanguage = stt.languageCode || language;
    }

    if (!transcript) {
      return NextResponse.json(
        { error: "No audio or text provided" },
        { status: 400 }
      );
    }

    // 2. Translate to English for accurate parsing
    const englishText = await translate(transcript, detectedLanguage, "en-IN");

    // 3. Sarvam 105B (Structured JSON extraction for workout log or 7-day routine)
    const parsed = await parseWithSarvam(mode, englishText);

    // 4. Sarvam 105B (Generate a short motivational coach tip in the user's language)
    const targetLang =
      detectedLanguage && detectedLanguage !== "unknown" ? detectedLanguage : "en-IN";
    const coachTip = await generateCoachTip(mode, parsed, targetLang);

    // 5. Bulbul (Text-to-Speech: speak the coach tip back in the user's language)
    let coachAudio: string | null = null;
    if (coachTip) {
      coachAudio = await synthesizeSpeech(coachTip, targetLang);
    }

    return NextResponse.json({
      mode,
      language: targetLang,
      transcript,
      englishText,
      parsed,
      coachTip,
      coachAudio, // base64 wav audio ready to play in the browser
    });
  } catch (err: unknown) {
    console.error("voice", err);
    return NextResponse.json({ error: "Sarvam could not process that. Please try again." }, { status: 500 });
  }
}