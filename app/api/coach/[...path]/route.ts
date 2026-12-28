import { NextResponse } from "next/server";
import { allow } from "@/lib/redis";
import { sessionHandle } from "@/lib/auth";
import { coachConfig } from "@/lib/coach";

/*
 * The Voice Agents browser SDK asks here for a short-lived signed WebSocket URL,
 * so the Sarvam key never reaches the browser. Audio then flows straight to Sarvam.
 */
export async function GET(req: Request) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  const handle = sessionHandle(req);
  if (!handle) return fail("Please sign in again.", 401);
  const coach = coachConfig();
  if (!coach) return fail("The coach is not set up yet.", 503);
  if (!(await allow(`coach:${handle}`, 6, 3600))) return fail("Hourly call limit reached.", 429);

  // Built from our own ids: whatever path the browser sent is ignored.
  const url = new URL(
    `https://apps.sarvam.ai/api/app-runtime/orgs/${coach.org_id}/workspaces/${coach.workspace_id}/apps/${coach.app_id}/url`
  );
  url.search = new URL(req.url).search;
  const res = await fetch(url, {
    headers: { "X-API-Key": process.env.SARVAM_AGENT_KEY || process.env.SARVAM_API_KEY! },
    cache: "no-store",
  });
  const body = await res.text();
  if (!res.ok) console.error("coach", res.status, body);
  return new NextResponse(body, {
    status: res.status,
    headers: { "Content-Type": res.headers.get("content-type") || "application/json" },
  });
}
