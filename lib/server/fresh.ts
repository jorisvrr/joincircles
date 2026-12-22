import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

/**
 * After a member changes something: re-render the page they're on and forget the pages the browser
 * kept for quick tab switches, so no screen goes on showing what was true before.
 */
export const changed = () => revalidatePath("/app", "layout");

/** The same, then on to another page. */
export function go(path: string): never {
  changed();
  redirect(path);
}
