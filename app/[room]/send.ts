import type { Command } from "@/lib/review";

/** A refused command: its status, and the server's own words when it has something to say. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    message = "",
  ) {
    super(message);
  }
}
/** The status of a refused command, or 0 when the connection failed. */
export const codeOf = (error: unknown) => (error instanceof Refusal ? error.status : 0);

/** Posts a command to the room this page was opened in. Throws a Refusal when it is refused. */
export async function send(command: Command) {
  const res = await fetch(location.pathname.replace(/\/+$/, "") + "/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) {
    const said = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new Refusal(res.status, typeof said?.error === "string" ? said.error : "");
  }
  return res;
}
