// Local stand-ins for Supabase Auth and the email provider. The site has no authentication bypass:
// it talks to these exactly as it talks to the real services.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { newSecret, totp } from "./totp.mjs";

const users = {
  "reviewer@example.invalid": "22222222-2222-4222-8222-222222222222",
  "outsider@example.invalid": "33333333-3333-4333-8333-333333333333",
};
const sessions = new Map(); // session id → user id
const tokens = new Map(); // token → { session, aal }
let factors = [];
let emails = [];

function token(session, aal) {
  const part = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const value = [
    part({ alg: "none" }),
    part({ sub: sessions.get(session), aal, session_id: session, exp: Math.floor(Date.now() / 1000) + 3600 }),
    randomUUID(),
  ].join(".");
  tokens.set(value, { session, aal });
  return value;
}
const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 176 176"><rect width="176" height="176" fill="#fff"/><text x="88" y="84" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#333">Local test:</text><text x="88" y="104" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#333">use the key below</text></svg>`;

createServer(async (req, res) => {
  let data = "";
  for await (const part of req) data += part;
  const body = data ? JSON.parse(data) : {};
  const send = (status, value = {}) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  };
  const path = req.url.split("?")[0];

  if (path === "/emails") {
    if (req.method === "GET") return send(200, emails);
    if (req.headers.authorization !== "Bearer re_test") return send(401);
    /* An address containing "bounce" is refused once, to exercise the retry. */
    const key = req.headers["idempotency-key"];
    /* Like the real service, a repeated key is accepted and not delivered a second time. */
    if (emails.some((e) => e.key === key && !e.refused)) return send(200, { id: randomUUID() });
    const refused = body.to[0].includes("bounce") && !emails.some((e) => e.key === key);
    emails.push({ key, refused, ...body });
    return send(refused ? 500 : 200, { id: randomUUID() });
  }
  if (path === "/reset") {
    sessions.clear();
    tokens.clear();
    factors = [];
    emails = [];
    return send(200);
  }
  if (req.headers.apikey !== "test") return send(401);
  if (path === "/auth/v1/health") return send(200);

  if (req.url === "/auth/v1/token?grant_type=password") {
    const id = users[body.email];
    if (!id || !body.password || body.password !== process.env.TEST_PASSWORD) return send(400);
    const session = randomUUID();
    sessions.set(session, id);
    return send(200, { access_token: token(session, "aal1"), expires_in: 3600 });
  }
  const current = tokens.get(req.headers.authorization?.slice(7));
  if (!current || !sessions.has(current.session)) return send(403);
  const user = sessions.get(current.session);
  const mine = factors.filter((f) => f.user === user);
  if (path === "/auth/v1/user")
    return send(200, {
      id: user,
      factors: mine.map(({ id, status }) => ({ id, status, factor_type: "totp" })),
    });
  if (path === "/auth/v1/logout") {
    sessions.delete(current.session);
    res.writeHead(204);
    return res.end();
  }
  if (path === "/auth/v1/factors") {
    if (current.aal !== "aal2" && mine.some((f) => f.status === "verified")) return send(403);
    const factor = { id: randomUUID(), user, status: "unverified", secret: newSecret() };
    factors.push(factor);
    return send(200, { id: factor.id, totp: { qr_code: "data:image/svg+xml;utf-8," + picture, secret: factor.secret, uri: `otpauth://totp/Circles:test?secret=${factor.secret}&issuer=Circles` } });
  }
  const [, id, step] = path.match(/^\/auth\/v1\/factors\/([^/]+)(?:\/(\w+))?$/) ?? [];
  const factor = mine.find((f) => f.id === id);
  if (!factor) return send(404);
  if (req.method === "DELETE") {
    if (factor.status === "verified" && current.aal !== "aal2") return send(403);
    factors = factors.filter((f) => f !== factor);
    return send(200);
  }
  if (step === "challenge") {
    factor.challenge = randomUUID();
    return send(200, { id: factor.challenge });
  }
  if (step === "verify") {
    const now = Math.floor(Date.now() / 30000);
    const good = [now - 1, now, now + 1].some((s) => totp(factor.secret, s) === body.code);
    if (body.challenge_id !== factor.challenge || !good) return send(422);
    factor.status = "verified";
    factor.challenge = undefined;
    return send(200, { access_token: token(current.session, "aal2") });
  }
  send(404);
}).listen(3382, "127.0.0.1");
