import "server-only";
import { db } from "./database";
import { platform } from "./platform";
import { reason } from "./reason";

/** `place` is a route as it is written in the code, such as /app/people/[handle]: it says nothing about anyone. */
export async function noteError(error: unknown, place: string, type: string) {
  const why = reason(error);
  console.error(`page.failed ${type} ${place} ${why}`);
  if (!platform()) return;
  await db()`select admin.count_error(${type + " " + place},${why})`.catch(() => {});
}
