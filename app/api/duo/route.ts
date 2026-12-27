import { NextResponse } from "next/server";
import crypto from "crypto";
import { redis, allow, cleanHandle } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { areBuddies } from "@/lib/social";
import { checkPhotos, validPhotos } from "@/lib/vision";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const KEEP = 60 * 24 * 60 * 60;
const SPORTS = ["gym", "running", "cycling", "swimming"];

export async function GET(req: Request) {
  const me = sessionHandle(req);
  if (!me) return fail("Please sign in again.", 401);
  const id = new URL(req.url).searchParams.get("id");
  const ids = id ? [id] : Object.keys((await redis.hgetall(`vouch:duos:${me}`)) || {});
  const all = await Promise.all(ids.map((i) => redis.get<any>(`vouch:duo:${i}`)));
  const mine = all.filter((s) => s && (s.by === me || s.partner === me));

  if (id) return mine[0] ? NextResponse.json({ photos: mine[0].photos }) : fail("Not found", 404);
  return NextResponse.json({
    sessions: mine
      .map(({ photos, ...session }) => session)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  });
}

export async function POST(req: Request) {
  try {
    const me = sessionHandle(req);
    if (!me) return fail("Please sign in again.", 401);
    const body = await req.json();

    // Partner confirms or declines.
    if (body.action === "confirm" || body.action === "decline") {
      const session = await redis.get<any>(`vouch:duo:${body.id}`);
      if (!session || session.partner !== me) return fail("Only your partner can confirm this.", 403);
      if (session.status !== "pending") return fail("Already answered.", 409);
      session.status = body.action === "confirm" ? "confirmed" : "declined";
      await redis.set(`vouch:duo:${session.id}`, session, { ex: KEEP });
      return NextResponse.json({ ok: true });
    }

    const partner = cleanHandle(body.partner);
    if (!partner || partner === me || !(await areBuddies(me, partner))) {
      return fail("Pick one of your buddies.", 403);
    }
    if (!validPhotos(body.photos)) return fail("Add three different photos.", 400);
    const sport = SPORTS.includes(body.sport) ? body.sport : "gym";
    const minutes = Math.min(300, Math.max(5, Number(body.minutes) || 30));
    if (!(await allow(`photos:${me}`, 15, 3600))) return fail("Hourly photo limit reached.", 429);

    const verdict = await checkPhotos(body.photos, `${sport}, ${minutes} minutes, two people together`, true);
    if (!verdict.pass) return fail(`AI check: ${verdict.reason} Upload again.`, 422);

    const id = crypto.randomUUID();
    const nameOf = async (h: string) => (await redis.get<{ name: string }>(`vouch:user:${h}`))?.name || h;
    await redis.set(
      `vouch:duo:${id}`,
      {
        id, by: me, byName: await nameOf(me), partner, partnerName: await nameOf(partner),
        sport, minutes, status: "pending", createdAt: new Date().toISOString(), photos: body.photos,
      },
      { ex: KEEP }
    );
    await redis.hset(`vouch:duos:${me}`, { [id]: 1 });
    await redis.hset(`vouch:duos:${partner}`, { [id]: 1 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("duo", err);
    return fail("The AI check is unavailable. Please try again.", 502);
  }
}
