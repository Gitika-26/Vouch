import { NextRequest, NextResponse } from "next/server";
import { transcribeAudio, parseWithSarvam, VoiceMode } from "@/lib/sarvam";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const mode = (formData.get("mode") as VoiceMode) || "routine";
    const audio = formData.get("audio") as Blob | null;
    const textFallback = formData.get("text") as string | null;

    let transcript = textFallback?.trim() || "";
    if (audio && audio.size > 0) {
      transcript = await transcribeAudio(audio);
    }

    if (!transcript) {
      return NextResponse.json(
        { error: "No audio or text provided" },
        { status: 400 }
      );
    }

    const parsed = await parseWithSarvam(mode, transcript);
    return NextResponse.json({ mode, transcript, parsed });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Voice pipeline error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}