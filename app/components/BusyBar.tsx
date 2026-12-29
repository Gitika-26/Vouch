"use client";

import { useEffect, useState } from "react";

/** A thin moving bar while the server is working, so a tapped button never looks ignored. */
export default function BusyBar() {
  const [busy, setBusy] = useState(0);

  useEffect(() => {
    const original = window.fetch;
    const tracked: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
      // Autosave runs quietly in the background.
      const show = url.includes("/api/") && !url.includes("/api/sync");
      if (show) setBusy((n) => n + 1);
      try {
        return await original(input, init);
      } finally {
        if (show) setBusy((n) => n - 1);
      }
    };
    window.fetch = tracked;
    return () => {
      window.fetch = original;
    };
  }, []);

  return busy > 0 ? <div className="busybar" role="progressbar" aria-label="Loading" /> : null;
}
