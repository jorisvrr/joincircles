// Local protocol fixture only. The site has no authentication bypass.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
const tokens = new Map();
createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.headers.apikey === "test") {
    const auth = req.headers.authorization;
    if (req.url === "/auth/v1/token?grant_type=password") {
      let data = "";
      for await (const part of req) data += part;
      const { email, password } = JSON.parse(data);
      if (password && password === process.env.TEST_PASSWORD) {
        const token = randomUUID();
        tokens.set(
          "Bearer " + token,
          email === "reviewer@example.invalid"
            ? "22222222-2222-4222-8222-222222222222"
            : randomUUID(),
        );
        return res.end(
          JSON.stringify({ access_token: token, expires_in: 3600 }),
        );
      }
    }
    if (tokens.has(auth)) {
      if (req.url === "/auth/v1/user")
        return res.end(JSON.stringify({ id: tokens.get(auth) }));
      if (req.url === "/auth/v1/logout?scope=local") {
        tokens.delete(auth);
        return res.end("{}");
      }
    }
  }
  res.writeHead(401).end("{}");
}).listen(3382, "127.0.0.1");
