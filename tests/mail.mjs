// A local stand-in for the email provider: it keeps every email and sends none. Sign-in, the
// database, live updates and files come from the local Supabase stack itself.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

let emails = [];
createServer(async (req, res) => {
  let data = "";
  for await (const part of req) data += part;
  const send = (status, value = {}) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  };
  const path = req.url.split("?")[0];
  if (path === "/reset") {
    emails = [];
    return send(200);
  }
  if (path !== "/emails") return send(404);
  if (req.method === "GET") return send(200, emails);
  if (req.headers.authorization !== "Bearer re_test") return send(401);
  const body = JSON.parse(data);
  const key = req.headers["idempotency-key"];
  /* Like the real service, a repeated key is accepted and not delivered a second time. */
  if (emails.some((e) => e.key === key && !e.refused)) return send(200, { id: randomUUID() });
  /* An address containing "bounce" is refused once, to exercise the retry. */
  const refused = body.to[0].includes("bounce") && !emails.some((e) => e.key === key);
  emails.push({ key, refused, ...body });
  send(refused ? 500 : 200, { id: randomUUID() });
}).listen(3382, "127.0.0.1");
