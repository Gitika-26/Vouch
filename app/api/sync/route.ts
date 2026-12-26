import { NextResponse } from "next/server";
import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const handle = searchParams.get("handle")?.toLowerCase().trim();
  if (!handle) {
    return NextResponse.json({ error: "Missing handle" }, { status: 400 });
  }
  const data = await redis.get(`vouch:data:${handle}`);
  return NextResponse.json({ data: data || null });
}

export async function POST(req: Request) {
  try {
    const { handle, data } = await req.json();
    const cleanHandle = String(handle || "").toLowerCase().trim();
    if (!cleanHandle) {
      return NextResponse.json({ error: "Missing handle" }, { status: 400 });
    }
    await redis.set(`vouch:data:${cleanHandle}`, data);
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Sync failed" },
      { status: 500 }
    );
  }
}