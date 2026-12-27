import { NextResponse } from "next/server";
import { redis, allow, cleanHandle } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { readSocial, areBuddies, connect, listConnections } from "@/lib/social";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const profileOf = (handle: string) =>
  redis.get<{ name: string; handle: string }>(`vouch:user:${handle}`);

/** Without ?handle: my buddies and requests. With it: that buddy's feed. */
export async function GET(req: Request) {
  try {
    const me = sessionHandle(req);
    if (!me) return fail("Please sign in again.", 401);
    const handle = cleanHandle(new URL(req.url).searchParams.get("handle"));
    if (!handle) return NextResponse.json(await listConnections(me));

    const profile = await profileOf(handle);
    if (!profile || !(await areBuddies(me, handle))) return fail("You're not buddies yet.", 403);

    const social = await readSocial(handle, await redis.get<any>(`vouch:data:${handle}`));
    return NextResponse.json({ buddy: { name: profile.name, handle }, ...social });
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
    const target = cleanHandle(targetHandle);
    if (!target) return fail("Missing target handle", 400);
    if (target === me) return fail("That's you. Pick a friend.", 400);
    const them = await profileOf(target);
    if (!them) return fail(`No account found for @${target}`, 404);
    if (!(await allow(`buddy:${me}`, 60, 3600))) return fail("Slow down a little.", 429);
    const myName = (await profileOf(me))?.name || me;

    if (action === "request") {
      if (await areBuddies(me, target)) return NextResponse.json({ ok: true, status: "buddies" });
      // If they already asked me, this accepts it.
      if (await redis.hget(`vouch:requests:${me}`, target)) {
        await connect(me, myName, target, them.name);
        return NextResponse.json({ ok: true, status: "buddies" });
      }
      await redis.hset(`vouch:requests:${target}`, { [me]: myName });
      return NextResponse.json({ ok: true, status: "sent" });
    }

    if (action === "accept") {
      if (!(await redis.hget(`vouch:requests:${me}`, target))) return fail("No request from them", 404);
      await connect(me, myName, target, them.name);
      return NextResponse.json({ ok: true });
    }

    if (action === "decline" || action === "remove") {
      await redis.hdel(`vouch:requests:${me}`, target);
      if (action === "remove") {
        await redis.hdel(`vouch:buddies:${me}`, target);
        await redis.hdel(`vouch:buddies:${target}`, me);
      }
      return NextResponse.json({ ok: true });
    }

    if (!(await areBuddies(me, target))) return fail("You're not buddies yet.", 403);

    if (action === "vouch") {
      const data = await redis.get<any>(`vouch:data:${target}`);
      if (!data?.logs?.some((l: any) => l.id === logId)) return fail("Workout not found", 404);
      const proof = await redis.hget<{ status: string }>(`vouch:proofs:${target}`, logId);
      if (proof?.status !== "passed") return fail("Their photos haven't passed the AI check yet.", 409);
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
