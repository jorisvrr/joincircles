import { submission } from "@/lib/application";
import { intake } from "@/lib/server/config";
import { allowed, store } from "@/lib/server/database";

function result(status: number) {
  return Response.json(
    { stored: status === 200 },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(status === 429 ? { "Retry-After": "900" } : {}),
      },
    },
  );
}
export async function POST(request: Request) {
  if (intake() === "closed") return result(503);
  const h = request.headers;
  if (
    h.get("sec-fetch-site") === "cross-site" ||
    h.get("content-type")?.split(";")[0] !== "application/json"
  )
    return result(403);
  if (!request.body || Number(h.get("content-length")) > 32768)
    return result(413);
  try {
    if (!(await allowed(h, "application"))) return result(429);
    const reader = request.body.getReader();
    let body = Buffer.alloc(0);
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (body.length + value.length > 32768) {
        await reader.cancel();
        return result(413);
      }
      body = Buffer.concat([body, value]);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(body.toString());
    } catch {
      return result(400);
    }
    const data = submission.safeParse(raw);
    if (!data.success) return result(400);
    return result((await store(data.data)) ? 200 : 409);
  } catch {
    console.error("intake.storage_unavailable");
    return result(503);
  }
}
