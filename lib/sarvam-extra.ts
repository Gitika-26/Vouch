/* Document AI (Sarvam Vision), Sarvam Prism and Dictate. */
const BASE = "https://api.sarvam.ai";
const auth = () => ({ "api-subscription-key": process.env.SARVAM_API_KEY! });

// ---- Document AI: asynchronous job (submit, poll, fetch) ----
export async function submitScan(file: File, language: string): Promise<string> {
  const form = new FormData();
  form.append("file", file, file.name || "chart.jpg");
  form.append("language", language === "unknown" ? "en-IN" : language);
  form.append("output_format", "md");
  const res = await fetch(`${BASE}/doc-ai/v1/job/parse`, { method: "POST", headers: auth(), body: form });
  if (!res.ok) throw new Error(`Document AI submit failed: ${await res.text()}`);
  return (await res.json()).job_id;
}

// Collects every text block, whatever nesting the results use.
function collectText(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => collectText(n, out));
  else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (["text", "markdown", "content"].includes(key) && typeof value === "string") out.push(value);
      else collectText(value, out);
    }
  }
  return out;
}

export async function readScan(jobId: string): Promise<{ done: false } | { done: true; text: string }> {
  const id = encodeURIComponent(jobId);
  const res = await fetch(`${BASE}/doc-ai/v1/job/${id}/status`, { headers: auth() });
  if (!res.ok) throw new Error(`Document AI status failed: ${await res.text()}`);
  const status = String((await res.json()).status).toLowerCase();
  if (status === "failed" || status === "rejected") throw new Error(`Document AI job ${status}`);
  if (status !== "completed" && status !== "partially_completed") return { done: false };

  const results = await fetch(`${BASE}/doc-ai/v1/job/${id}/results`, { headers: auth() });
  if (!results.ok) throw new Error(`Document AI results failed: ${await results.text()}`);
  const body = await results.json();
  const text = collectText(body).join("\n").trim();
  if (!text) console.warn("Document AI returned no text. Shape:", JSON.stringify(body).slice(0, 500));
  return { done: true, text };
}

// ---- Prism: probability that a note describes actually doing the dare ----
export async function scoreProof(dare: string, note: string): Promise<number | null> {
  try {
    const res = await fetch(`${BASE}/v2/systemone`, {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "sarvam-prism",
        state: `Dare: ${dare}\nWhat the person says they did: ${note}`,
        questions: {
          done: {
            type: "noul",
            instructions:
              "Does the person's account say they actually completed the whole dare, not merely plan, skip or partly do it?",
          },
        },
      }),
    });
    if (!res.ok) {
      console.warn("Prism failed:", await res.text());
      return null;
    }
    const score = (await res.json()).answers?.done?.noul;
    return typeof score === "number" ? score : null;
  } catch {
    return null;
  }
}

// ---- Dictate: speech to clean written text (30 s clips) ----
export async function dictate(audio: Blob, language: string): Promise<string> {
  const form = new FormData();
  form.append("file", audio, "note.webm");
  // Dictate uses or-IN for Odia; the other Sarvam APIs use od-IN.
  form.append("language_code", language === "unknown" ? "auto" : language === "od-IN" ? "or-IN" : language);
  const res = await fetch(`${BASE}/v2/dictate`, { method: "POST", headers: auth(), body: form });
  if (!res.ok) throw new Error(`Dictate failed: ${await res.text()}`);
  return String((await res.json()).text || "").trim();
}
