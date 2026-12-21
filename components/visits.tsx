"use client";
import { Analytics } from "@vercel/analytics/next";

const open = new Set(["/", "/apply", "/privacy"]);
/**
 * Vercel's cookieless page counts, for the public pages only. The review room and the member
 * platform never report anything to Vercel: this isn't on their pages, and every address outside
 * the list is dropped here as well. Query strings are never sent.
 */
export function Visits() {
  return (
    <Analytics
      beforeSend={(event) => {
        const { origin, pathname } = new URL(event.url);
        return open.has(pathname) ? { ...event, url: origin + pathname } : null;
      }}
    />
  );
}
