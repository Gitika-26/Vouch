import { NextRequest, NextResponse } from "next/server";
import {
  transcribeAudio,
  translateToEnglish,
  parseWithSarvam,
  generateCoachTip,
  synthesizeSpeech,
  VoiceMode,
} from "@/lib/sarvam";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const mode = (formData.get("mode") as VoiceMode) || "routine";
    const language = (formData.get("language") as string) || "unknown"; // e.g. "hi-IN", "ta-IN", or "unknown" (auto-detect)
    const audio = formData.get("audio") as Blob | null;
    const textFallback = formData.get("text") as string | null;

    // 1. Saaras (Speech-to-Text in any of the 10 Indian languages + auto-detect)
    let transcript = textFallback?.trim() || "";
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

    // 2. Mayura (Translate non-English transcript to English for accurate parsing)
    const englishText =
      detectedLanguage && detectedLanguage !== "en-IN" && detectedLanguage !== "unknown"
        ? await translateToEnglish(transcript, detectedLanguage)
        : transcript;

    // 3. Sarvam-M (Structured JSON extraction for workout log or 7-day routine)
    const parsed = await parseWithSarvam(mode, englishText);

    // 4. Sarvam-M (Generate a short motivational coach tip in the user's language)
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
    const message = err instanceof Error ? err.message : "Voice pipeline error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}