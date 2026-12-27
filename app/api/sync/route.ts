import { NextResponse } from "next/server";
import { redis } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { readSocial } from "@/lib/social";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  try {
    const handle = sessionHandle(req);
    if (!handle) return fail("Please sign in again.", 401);
    const data = await redis.get<any>(`vouch:data:${handle}`);
    const social = await readSocial(handle, data);
    return NextResponse.json({ data: data ? { ...data, ...social } : null, ...social });
  } catch (err) {
    console.error("sync read", err);
    return fail("Could not load your data.", 500);
  }
}

export async function POST(req: Request) {
  try {
    const handle = sessionHandle(req);
    if (!handle) return fail("Please sign in again.", 401);
    const { data } = await req.json();
    if (!data || !Array.isArray(data.logs)) return fail("Invalid data", 400);
    if (JSON.stringify(data).length > 500_000) return fail("Too much data", 413);

    // Migrate legacy vouches/dares before the old blob is replaced.
    await readSocial(handle, await redis.get<any>(`vouch:data:${handle}`));

    const { activeDare, proofs, ...rest } = data;
    const logs = data.logs.map(({ vouched, vouchedBy, ...log }: any) => log);
    await redis.set(`vouch:data:${handle}`, { ...rest, logs });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("sync write", err);
    return fail("Sync failed", 500);
  }
}
