import { NextResponse } from "next/server";
import { redis, allow } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { submitScan, readScan } from "@/lib/sarvam-extra";
import { parseWithSarvam } from "@/lib/sarvam";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const TYPES = ["image/jpeg", "image/png", "application/pdf"];

/** Start a Document AI job for a photo or PDF of a workout chart. */
export async function POST(req: Request) {
  try {
    const handle = sessionHandle(req);
    if (!handle) return fail("Please sign in again.", 401);
    const form = await req.formData();
    const file = form.get("file") as File | null;
    if (!file || !TYPES.includes(file.type)) return fail("Upload a JPG, PNG or PDF.", 400);
    if (file.size > 4_000_000) return fail("Keep the file under 4 MB.", 413);
    if (!(await allow(`scan:${handle}`, 10, 3600))) return fail("Hourly scan limit reached.", 429);

    const jobId = await submitScan(file, String(form.get("language") || "unknown"));
    await redis.set(`vouch:scan:${jobId}`, handle, { ex: 3600 });
    return NextResponse.json({ jobId });
  } catch (err) {
    console.error("scan submit", err);
    return fail("Couldn't read that file. Try again.", 500);
  }
}

/** Poll the job; once text is ready, turn it into a 7-day routine. */
export async function GET(req: Request) {
  try {
    const handle = sessionHandle(req);
    if (!handle) return fail("Please sign in again.", 401);
    const jobId = new URL(req.url).searchParams.get("jobId") || "";
    if ((await redis.get(`vouch:scan:${jobId}`)) !== handle) return fail("Scan not found", 404);

    const scan = await readScan(jobId);
    if (!scan.done) return NextResponse.json({ done: false });
    if (!scan.text) return fail("No text found. Try a clearer photo.", 422);

    const parsed = await parseWithSarvam<{ days: unknown[] }>(
      "routine",
      `This is a workout chart read from a document:\n${scan.text.slice(0, 4000)}`
    );
    return NextResponse.json({ done: true, days: parsed.days || [] });
  } catch (err) {
    console.error("scan read", err);
    return fail("Couldn't turn that chart into a routine.", 500);
  }
}
