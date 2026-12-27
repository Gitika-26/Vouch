import { NextResponse } from "next/server";
import { redis, allow, cleanHandle } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { readSocial } from "@/lib/social";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const profileOf = (handle: string) =>
  redis.get<{ name: string; handle: string }>(`vouch:user:${handle}`);

export async function GET(req: Request) {
  try {
    if (!sessionHandle(req)) return fail("Please sign in again.", 401);
    const handle = cleanHandle(new URL(req.url).searchParams.get("handle"));
    if (!handle) return fail("Missing buddy handle", 400);

    const profile = await profileOf(handle);
    if (!profile) return fail(`No account found for @${handle}`, 404);

    const social = await readSocial(handle, await redis.get<any>(`vouch:data:${handle}`));
    return NextResponse.json({
      buddy: { name: profile.name, handle: profile.handle },
      ...social,
    });
  } catch (err) {
    console.error("buddy read", err);
    return fail("Failed to load buddy", 500);
  }
}

export async function POST(req: Request) {
  try {
    const me = sessionHandle(req);
    if (!me) return fail("Please sign in again.", 401);
    const { action, targetHandle, logId, dare } = await req.json();

    if (action === "completeDare") {
      const current = await redis.get<any>(`vouch:dare:${me}`);
      if (!current) return fail("No active dare", 404);
      await redis.set(`vouch:dare:${me}`, { ...current, status: "completed" });
      return NextResponse.json({ ok: true });
    }

    const target = cleanHandle(targetHandle);
    if (!target) return fail("Missing target handle", 400);
    if (target === me) return fail("You can't vouch for or dare yourself.", 400);
    if (!(await profileOf(target))) return fail(`No account found for @${target}`, 404);
    if (!(await allow(`buddy:${me}`, 60, 3600))) return fail("Slow down a little.", 429);

    const myName = (await profileOf(me))?.name || me;

    if (action === "vouch") {
      const data = await redis.get<any>(`vouch:data:${target}`);
      if (!data?.logs?.some((l: any) => l.id === logId)) return fail("Workout not found", 404);
      await redis.hset(`vouch:vouches:${target}`, { [logId]: myName });
      return NextResponse.json({ ok: true });
    }

    if (action === "dare") {
      await redis.set(`vouch:dare:${target}`, {
        id: Date.now().toString(),
        title: String(dare?.title || "50 Pushups Today").slice(0, 80),
        description: `Sent live by ${myName} (@${me})`,
        fromBuddy: myName,
        status: "active",
      });
      return NextResponse.json({ ok: true });
    }

    return fail("Unknown action", 400);
  } catch (err) {
    console.error("buddy write", err);
    return fail("Buddy action failed", 500);
  }
}
