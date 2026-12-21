import { after } from "next/server";
import { submission } from "@/lib/application";
import { blockers, intake } from "@/lib/server/config";
import { allowed, store } from "@/lib/server/database";
import { mail } from "@/lib/server/mail";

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
  if (intake() === "closed") {
    console.warn("intake.closed waiting for: " + blockers().join(", "));
    return result(503);
  }
  const h = request.headers;
  /* Browsers always send Origin with a POST. Only this site's own form may submit. */
  if (
    h.get("sec-fetch-site") === "cross-site" ||
    !h.has("host") ||
    URL.parse(h.get("origin") ?? "")?.host !== h.get("host") ||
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
    if (!(await store(data.data))) return result(409);
    /* Stored is what counts. The emails follow, and the review room shows whether they went. */
    const { requestId, answers } = data.data;
    after(async () => {
      try {
        await mail(requestId, answers);
      } catch {
        console.error("mail.unavailable");
      }
    });
    return result(200);
  } catch {
    console.error("intake.storage_unavailable");
    return result(503);
  }
}
