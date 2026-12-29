import { AgentSpec, SarvamManagedAgents } from "@sarvam/managed-agents";

/* The Cowork agent (Sarvam Managed Agents) that writes the weekly recap post. */
const recapWriter = new AgentSpec({
  name: "vouch-recap-writer",
  instructions: [
    "You write a short social post about one person's week of workouts, in their own voice (first person).",
    "You get JSON with the facts and the language to write in.",
    "Use only those facts. Never invent numbers, sports, feelings or achievements.",
    "If the week was weak, be honest and light about it. No shaming, nothing about body or weight.",
    "Sound like a real person. At most 240 characters and at most two hashtags.",
    "Reply with the post only: no quotes, no explanation. Do not use any tools.",
  ].join("\n"),
});

export interface WeekFacts {
  language: string;
  days_worked_out: number;
  weekly_goal_days: number;
  total_minutes: number;
  sports: string[];
  workouts_vouched_by_a_friend: number;
  planned_days_missed: string[];
}

export async function writeRecapPost(facts: WeekFacts): Promise<string> {
  const sarvam = new SarvamManagedAgents({ apiKey: process.env.SARVAM_COWORK_KEY || process.env.SARVAM_API_KEY });
  const result = await sarvam.agents.run(recapWriter, JSON.stringify(facts), {
    poll: { maxWaitMs: 45_000 },
  });
  const post = result.outputText.trim();
  if (!post) throw new Error("The Cowork agent returned no text");
  return post.slice(0, 500);
}
