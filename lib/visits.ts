/** The public pages Vercel may count. Everything else, the review room above all, never leaves the browser. */
export const counted = ["/", "/apply", "/privacy"] as const;

/**
 * What a page view may tell Vercel: only the address of a public page, without its query string or
 * anything after #. Any other address gives null, and the view isn't sent at all.
 */
export function countable(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  return (counted as readonly string[]).includes(parsed.pathname) ? parsed.origin + parsed.pathname : null;
}
