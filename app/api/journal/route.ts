import { NextResponse } from "next/server";
import { allow } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { dictate } from "@/lib/sarvam-extra";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  try {
    const handle = sessionHandle(req);
    if (!handle) return fail("Please sign in again.", 401);
    const form = await req.formData();
    const audio = form.get("audio") as Blob | null;
    if (!audio?.size) return fail("No audio received.", 400);
    if (audio.size > 2_000_000) return fail("Keep it under 30 seconds.", 413);
    if (!(await allow(`dictate:${handle}`, 40, 3600))) return fail("Hourly limit reached.", 429);

    const text = await dictate(audio, String(form.get("language") || "unknown"));
    if (!text) return fail("Didn't catch that. Try again.", 422);
    return NextResponse.json({ text });
  } catch (err) {
    console.error("journal", err);
    return fail("Dictation failed. Please try again.", 500);
  }
}
