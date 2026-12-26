import { NextResponse } from "next/server";
import { Redis } from "@upstash/redis";
import crypto from "crypto";

const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN!,
});

function hashPin(pin: string) {
  return crypto.createHash("sha256").update(pin).digest("hex");
}

export async function POST(req: Request) {
  try {
    const { mode, name, handle, pin } = await req.json();
    const cleanHandle = String(handle || "")
      .trim()
      .toLowerCase()
      .replace(/^@/, "")
      .replace(/[^a-z0-9_]/g, "");

    if (!cleanHandle || !pin || String(pin).length < 4) {
      return NextResponse.json(
        { error: "Enter a valid handle and at least a 4-digit PIN." },
        { status: 400 }
      );
    }

    const userKey = `vouch:user:${cleanHandle}`;
    const existing = await redis.get<{
      name: string;
      handle: string;
      pinHash: string;
    }>(userKey);

    if (mode === "signup") {
      if (existing) {
        return NextResponse.json(
          { error: "That handle is already taken. Try signing in!" },
          { status: 409 }
        );
      }
      const profile = {
        name: String(name || cleanHandle).trim(),
        handle: cleanHandle,
        pinHash: hashPin(String(pin)),
      };
      await redis.set(userKey, profile);
      return NextResponse.json({
        user: { name: profile.name, handle: profile.handle },
      });
    }

    if (!existing) {
      return NextResponse.json(
        { error: "Account not found. Switch to Create Account." },
        { status: 404 }
      );
    }
    if (existing.pinHash !== hashPin(String(pin))) {
      return NextResponse.json(
        { error: "Incorrect PIN. Please try again." },
        { status: 401 }
      );
    }

    return NextResponse.json({
      user: { name: existing.name, handle: existing.handle },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Auth server error" },
      { status: 500 }
    );
  }
}