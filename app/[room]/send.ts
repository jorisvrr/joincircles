import type { Command } from "@/lib/review";

/** Posts a command to the room this page was opened in. Throws the status when it is refused. */
export async function send(command: Command) {
  const res = await fetch(location.pathname.replace(/\/+$/, "") + "/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw res.status;
  return res;
}
