import "server-only";

/**
 * Why something failed, in words that are safe to log. An error can quote the row it was working on,
 * so only these get through: codes from the database or the network, the storage service's own
 * messages (it only ever sees an encrypted file and its name) and ours.
 */
export function reason(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  if (/^Vercel Blob: /.test(error.message)) return error.message.slice(0, 200).replace(/\s+/g, " ");
  if (/^[a-z]+\.[a-z_]+$/.test(error.message)) return error.message;
  for (const from of [error, error.cause]) {
    const code = (from as { code?: unknown } | undefined)?.code;
    if (typeof code === "string" && /^[A-Z0-9_]{3,40}$/.test(code)) return code;
  }
  return ["TypeError", "RangeError", "TimeoutError", "AbortError"].includes(error.name) ? error.name : "unknown";
}
