import { NextResponse } from "next/server";
import { redis, allow, cleanHandle } from "@/lib/redis";
import { createToken, hashPin, verifyPin } from "@/lib/auth";

interface Profile {
  name: string;
  handle: string;
  pinHash: string;
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  try {
    const { mode, name, handle: rawHandle, pin: rawPin } = await req.json();
    const handle = cleanHandle(rawHandle);
    const pin = String(rawPin || "");

    if (!handle || !/^\d{4,8}$/.test(pin)) {
      return fail("Enter a valid handle and a 4 to 8 digit PIN.", 400);
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
    if (!(await allow(`auth-ip:${ip}`, 30, 900))) {
      return fail("Too many attempts. Try again in 15 minutes.", 429);
    }

    const userKey = `vouch:user:${handle}`;

    if (mode === "signup") {
      const profile: Profile = {
        name: String(name || handle).trim().slice(0, 40),
        handle,
        pinHash: hashPin(pin),
      };
      const created = await redis.set(userKey, profile, { nx: true });
      if (!created) return fail("That handle is already taken. Try signing in!", 409);
      return NextResponse.json({
        user: { name: profile.name, handle, token: createToken(handle) },
      });
    }

    const attemptsKey = `pin:${handle}`;
    if (!(await allow(attemptsKey, 8, 900))) {
      return fail("Too many attempts for this handle. Try again in 15 minutes.", 429);
    }

    const existing = await redis.get<Profile>(userKey);
    if (!existing) return fail("Account not found. Switch to Create Account.", 404);
    if (!verifyPin(pin, existing.pinHash)) return fail("Incorrect PIN. Please try again.", 401);

    await redis.del(`vouch:rl:${attemptsKey}`);
    if (!existing.pinHash.startsWith("scrypt$")) {
      await redis.set(userKey, { ...existing, pinHash: hashPin(pin) });
    }

    return NextResponse.json({
      user: { name: existing.name, handle, token: createToken(handle) },
    });
  } catch (err) {
    console.error("auth", err);
    return fail("Sign-in is unavailable right now. Please try again.", 500);
  }
}
