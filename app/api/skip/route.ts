import { NextResponse } from "next/server";
import { allow, redis } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { transcribeAudio, translate } from "@/lib/sarvam";
import { CLONE_LANGUAGES, cloneVoice, writePepTalk } from "@/lib/sarvam-voice";
import { coachConfig } from "@/lib/coach";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The reason someone started, recorded once in their own voice. */
interface Why {
  audio: string;
  text: string;
  language: string;
}

export async function GET(req: Request) {
  const handle = sessionHandle(req);
  if (!handle) return fail("Please sign in again.", 401);
  const why = await redis.get<Why>(`vouch:why:${handle}`);
  return NextResponse.json({
    why: why ? { text: why.text, audio: why.audio } : null,
    coach: coachConfig(),
  });
}

export async function POST(req: Request) {
  try {
    const handle = sessionHandle(req);
    if (!handle) return fail("Please sign in again.", 401);
    const form = await req.formData();
    const action = String(form.get("action"));
    const key = `vouch:why:${handle}`;

    if (action === "delete") {
      await redis.del(key);
      return NextResponse.json({ ok: true });
    }

    if (action === "save") {
      if (form.get("consent") !== "yes") return fail("Please tick the consent box first.", 400);
      const file = form.get("audio") as Blob | null;
      if (!file?.size) return fail("No audio received.", 400);
      if (file.size > 600_000) return fail("Keep it under 15 seconds.", 413);
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes.subarray(0, 4).toString() !== "RIFF") return fail("Please record again.", 400);
      if (!(await allow(`why:${handle}`, 10, 3600))) return fail("Hourly limit reached.", 429);

      const heard = await transcribeAudio(new Blob([new Uint8Array(bytes)], { type: "audio/wav" }));
      if (!heard.transcript) return fail("Didn't catch that. Try again somewhere quieter.", 422);
      const why: Why = { audio: bytes.toString("base64"), text: heard.transcript, language: heard.languageCode };
      await redis.set(key, why);
      return NextResponse.json({ why: { text: why.text, audio: why.audio } });
    }

    if (action === "hear") {
      const why = await redis.get<Why>(key);
      if (!why) return fail("Record your reason first.", 404);
      if (!(await allow(`hear:${handle}`, 10, 3600))) return fail("Hourly limit reached.", 429);

      const chosen = String(form.get("language"));
      const language = CLONE_LANGUAGES[chosen] ? chosen : CLONE_LANGUAGES[why.language] ? why.language : "en-IN";
      const days = Math.max(0, Math.min(1000, Number(form.get("days")) || 0));
      const task = String(form.get("task") || "a workout").slice(0, 80);

      let text: string;
      let written = true;
      try {
        text = await writePepTalk(why.text, days, task, language);
      } catch (err) {
        // Fall back to their own reason, so there is still something to hear.
        console.error("peptalk", err);
        text = (await translate(why.text, why.language, language)).slice(0, 450);
        written = false;
      }
      try {
        const audio = await cloneVoice(Buffer.from(why.audio, "base64"), why.text, text, language);
        return NextResponse.json({ text, audio, cloned: true, written });
      } catch (err) {
        // Still show the words and play the real recording.
        console.error("clone", err);
        return NextResponse.json({ text, audio: why.audio, cloned: false, written });
      }
    }

    return fail("Unknown action.", 400);
  } catch (err) {
    console.error("skip", err);
    return fail("Something went wrong. Please try again.", 500);
  }
}
