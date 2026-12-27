import { NextResponse } from "next/server";
import crypto from "crypto";
import { redis, allow, cleanHandle } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { areBuddies } from "@/lib/social";
import { checkPhotos, validPhotos } from "@/lib/vision";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const KEEP = 14 * 24 * 60 * 60;

/** View proof photos: the owner and accepted buddies only. */
export async function GET(req: Request) {
  const me = sessionHandle(req);
  if (!me) return fail("Please sign in again.", 401);
  const params = new URL(req.url).searchParams;
  const handle = cleanHandle(params.get("handle")) || me;
  if (handle !== me && !(await areBuddies(me, handle))) return fail("You're not buddies.", 403);
  const photos = await redis.get<string[]>(`vouch:photos:${handle}:${params.get("logId")}`);
  return photos ? NextResponse.json({ photos }) : fail("Photos have expired.", 404);
}

/** Upload before, break and after photos for one workout; the AI checks them. */
export async function POST(req: Request) {
  try {
    const me = sessionHandle(req);
    if (!me) return fail("Please sign in again.", 401);
    const { logId, photos } = await req.json();
    if (!validPhotos(photos)) return fail("Add three different photos.", 400);

    const data = await redis.get<any>(`vouch:data:${me}`);
    const log = data?.logs?.find((l: any) => l.id === logId);
    if (!log) return fail("Save the workout first, then try again.", 404);
    if (!(await allow(`photos:${me}`, 15, 3600))) return fail("Hourly photo limit reached.", 429);

    // The same picture can't prove two different workouts.
    const hashes = photos.map((p) => crypto.createHash("sha256").update(p).digest("hex"));
    for (const hash of hashes) {
      const usedFor = await redis.hget(`vouch:used:${me}`, hash);
      if (usedFor && String(usedFor) !== `log-${logId}`) {
        return fail("One of these photos was already used for another workout.", 409);
      }
    }

    const verdict = await checkPhotos(photos, `${log.sport}, ${log.duration_minutes} minutes`, false);
    const proof = { status: verdict.pass ? "passed" : "rejected", reason: verdict.reason };
    await redis.hset(`vouch:proofs:${me}`, { [logId]: proof });
    if (verdict.pass) {
      await redis.set(`vouch:photos:${me}:${logId}`, photos, { ex: KEEP });
      for (const hash of hashes) await redis.hset(`vouch:used:${me}`, { [hash]: `log-${logId}` });
    }
    return NextResponse.json({ proof });
  } catch (err) {
    console.error("photos", err);
    return fail("The AI check is unavailable. Please try again.", 502);
  }
}
