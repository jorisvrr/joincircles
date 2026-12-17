import "server-only";

const ours = new Set(["P0001", "P0002", "P0429", "22023", "42501", "23505"]);

/** A message safe to show a member. Our own database exceptions are written for people; anything
 *  else (constraint names, permission errors) becomes a plain retry message. */
export function friendly(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return undefined;
  const message = error.message ?? "";
  if (error.code === "P0429") return "You're doing that a lot. Try again a little later.";
  if (error.code === "23505") return "That's already taken.";
  if (error.code && ours.has(error.code) && !/permission denied|violates|duplicate key|relation|column/.test(message))
    return message;
  if (error.code === "23514" || error.code === "22001") return "Something in that doesn't fit. Check it and try again.";
  return "Something went wrong. Try again.";
}
