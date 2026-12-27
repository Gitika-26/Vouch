import { NextResponse } from "next/server";
import { redis, allow } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const SPORTS = ["gym", "running", "cycling", "swimming"];
const TIMES = ["morning", "afternoon", "evening", "night"];
const WANTS = ["duo", "group"];
const clip = (v: unknown, n: number) => String(v || "").trim().slice(0, n);

export async function GET(req: Request) {
  const me = sessionHandle(req);
  if (!me) return fail("Please sign in again.", 401);
  const all = (await redis.hgetall<Record<string, any>>("vouch:finder")) || {};
  const mine = all[me] || null;
  // Same city counts most, then sport, then time of day.
  const score = (p: any) =>
    mine
      ? (p.city.toLowerCase() === mine.city.toLowerCase() ? 4 : 0) +
        (p.sport === mine.sport ? 2 : 0) +
        (p.time === mine.time ? 1 : 0)
      : 0;
  const people = Object.entries(all)
    .filter(([handle]) => handle !== me)
    .map(([handle, p]) => ({ ...p, handle, score: score(p) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);
  return NextResponse.json({ mine, people: mine ? people : [] });
}

export async function POST(req: Request) {
  const me = sessionHandle(req);
  if (!me) return fail("Please sign in again.", 401);
  const body = await req.json();
  if (body.action === "leave") {
    await redis.hdel("vouch:finder", me);
    return NextResponse.json({ ok: true });
  }
  if (!body.adult) return fail("The finder is for people aged 18 or over.", 400);
  const city = clip(body.city, 30);
  if (!city || !SPORTS.includes(body.sport) || !TIMES.includes(body.time) || !WANTS.includes(body.want)) {
    return fail("Fill in your city, sport, time and what you want.", 400);
  }
  if (!(await allow(`finder:${me}`, 20, 3600))) return fail("Slow down a little.", 429);
  const profile = await redis.get<{ name: string }>(`vouch:user:${me}`);
  await redis.hset("vouch:finder", {
    [me]: { name: profile?.name || me, city, sport: body.sport, time: body.time, want: body.want, about: clip(body.about, 120) },
  });
  return NextResponse.json({ ok: true });
}
