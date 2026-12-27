import { NextResponse } from "next/server";
import { redis, allow } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { scoreProof } from "@/lib/sarvam-extra";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Complete the active dare with a short account of what was done. */
export async function POST(req: Request) {
  try {
    const handle = sessionHandle(req);
    if (!handle) return fail("Please sign in again.", 401);
    const note = String((await req.json()).note || "").trim().slice(0, 500);
    if (note.length < 5) return fail("Say what you did first.", 400);
    if (!(await allow(`proof:${handle}`, 20, 3600))) return fail("Slow down a little.", 429);

    const current = await redis.get<any>(`vouch:dare:${handle}`);
    if (!current || current.status !== "active") return fail("No active dare", 404);

    const score = await scoreProof(current.title, note);
    // A clearly failing account keeps the dare open. If Prism is down, the buddy judges.
    if (score !== null && score < 0.35) {
      return fail("That doesn't sound finished yet. Tell us what you completed.", 422);
    }
    const dare = { ...current, status: "completed", proof: note, proofScore: score };
    await redis.set(`vouch:dare:${handle}`, dare);
    return NextResponse.json({ dare });
  } catch (err) {
    console.error("proof", err);
    return fail("Couldn't check that. Try again.", 500);
  }
}
