import type { Instrumentation } from "next";

/**
 * Counts errors in the site's own pages, per day: which part and what kind, never the address someone
 * visited, their input or the message itself. The review room lists them under Security.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { noteError } = await import("./lib/server/note-error");
  await noteError(error, context.routePath, context.routeType);
};
