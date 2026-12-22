"use client";
import { Analytics } from "@vercel/analytics/next";
import { countable } from "@/lib/visits";

/**
 * Vercel's cookieless page counts, for the public pages only. The review room never reports anything
 * to Vercel: this isn't on its page, and every address outside the list is dropped here as well.
 * Query strings are never sent.
 */
export function Visits() {
  return (
    <Analytics
      beforeSend={(event) => {
        const url = countable(event.url);
        return url ? { ...event, url } : null;
      }}
    />
  );
}
