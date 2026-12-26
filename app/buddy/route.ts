import { NextResponse } from "next/server";
import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const handle = searchParams
      .get("handle")
      ?.trim()
      .toLowerCase()
      .replace(/^@/, "");

    if (!handle) {
      return NextResponse.json({ error: "Missing buddy handle" }, { status: 400 });
    }

    const profile = await redis.get<{ name: string; handle: string }>(
      `vouch:user:${handle}`
    );
    if (!profile) {
      return NextResponse.json(
        { error: `No account found for @${handle}` },
        { status: 404 }
      );
    }

    const data = await redis.get<any>(`vouch:data:${handle}`);
    return NextResponse.json({
      buddy: { name: profile.name, handle: profile.handle },
      logs: data?.logs || [],
      activeDare: data?.activeDare || null,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load buddy" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action, targetHandle, fromName, logId, dare } = body;
    const cleanTarget = String(targetHandle || "")
      .trim()
      .toLowerCase()
      .replace(/^@/, "");

    if (!cleanTarget) {
      return NextResponse.json({ error: "Missing target handle" }, { status: 400 });
    }

    const dataKey = `vouch:data:${cleanTarget}`;
    const existingData = (await redis.get<any>(dataKey)) || {
      weeks: [],
      routinesByWeek: {},
      logs: [],
      activeDare: null,
      buddyName: "",
    };

    if (action === "vouch") {
      existingData.logs = (existingData.logs || []).map((l: any) =>
        l.id === logId ? { ...l, vouched: true, vouchedBy: fromName } : l
      );
      await redis.set(dataKey, existingData);
      return NextResponse.json({ ok: true, logs: existingData.logs });
    }

    if (action === "dare") {
      existingData.activeDare = {
        id: Date.now().toString(),
        title: String(dare?.title || "50 Pushups Today"),
        description: String(dare?.description || "Prove you showed up today 🔥"),
        fromBuddy: String(fromName || "Your Buddy"),
        status: "active",
      };
      await redis.set(dataKey, existingData);
      return NextResponse.json({ ok: true, activeDare: existingData.activeDare });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Buddy action failed" },
      { status: 500 }
    );
  }
}