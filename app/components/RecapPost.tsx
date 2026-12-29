"use client";

import { useState } from "react";

export interface RecapFacts {
  language: string;
  days: number;
  goal: number;
  minutes: number;
  sports: string[];
  vouched: number;
  missed: string[];
}

export default function RecapPost({ token, facts }: { token: string; facts: RecapFacts }) {
  const [post, setPost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function write() {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const res = await fetch("/api/recap", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(facts),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Something went wrong");
      setPost(json.post);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(post);
      setCopied(true);
    } catch {
      setError("Couldn't copy. Select the text and copy it yourself.");
    }
  }

  return (
    <section className="vouch-card vouch-box">
      <h2 className="vouch-h2">Recap post</h2>
      <p className="vouch-muted">A Sarvam Cowork agent turns this week&apos;s numbers into a post you can share.</p>
      <button type="button" className="vouch-btn-red vouch-pill" disabled={busy} onClick={write}>
        {busy ? "Writing… this can take a while" : post ? "Write another" : "Make my recap post"}
      </button>
      {post && (
        <>
          <textarea
            className="vouch-input"
            aria-label="Your recap post"
            rows={4}
            value={post}
            onChange={(e) => {
              setPost(e.target.value);
              setCopied(false);
            }}
            style={{ width: "100%", marginTop: 12 }}
          />
          <div className="wrap" style={{ marginTop: 8 }}>
            <button type="button" className="vouch-pill" onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </button>
            <a
              className="vouch-pill"
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(post)}`}
              style={{ background: "#ffffff", border: "1px solid #d9d9d9", color: "#111111", textDecoration: "none" }}
              target="_blank"
              rel="noreferrer"
            >
              Post on X
            </a>
          </div>
        </>
      )}
      {error && <div className="vouch-error">{error}</div>}
    </section>
  );
}
