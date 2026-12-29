import { NextResponse } from "next/server";
import { allow } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { writeRecapPost } from "@/lib/cowork";

export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const count = (v: unknown) => Math.max(0, Math.min(10000, Math.round(Number(v) || 0)));
const words = (v: unknown) => (Array.isArray(v) ? v.slice(0, 7).map((s) => String(s).slice(0, 20)) : []);

export async function POST(req: Request) {
  const handle = sessionHandle(req);
  if (!handle) return fail("Please sign in again.", 401);
  try {
    const body = await req.json();
    if (!(await allow(`recap:${handle}`, 8, 3600))) return fail("Hourly limit reached.", 429);
    // Only these facts are sent: no name, handle, notes or photos.
    const post = await writeRecapPost({
      language: String(body.language || "English").slice(0, 30),
      days_worked_out: count(body.days),
      weekly_goal_days: count(body.goal),
      total_minutes: count(body.minutes),
      sports: words(body.sports),
      workouts_vouched_by_a_friend: count(body.vouched),
      planned_days_missed: words(body.missed),
    });
    return NextResponse.json({ post });
  } catch (err) {
    console.error("recap", err);
    return fail("The Cowork agent couldn't write your post. Please try again.", 502);
  }
}
