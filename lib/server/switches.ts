import "server-only";
import { db } from "./database";
import { platform } from "./platform";
import type { Switch } from "../review";

/** The switches from the review room, for the server itself. Null where the platform isn't switched on. */
export async function platformSwitches() {
  if (!platform()) return null;
  const [row] = await db()`select admin.settings() as s`;
  return row.s as Record<Switch, boolean> & { invitation_days: number };
}
/** Whether new applications are welcome. Without the platform only the environment decides. */
export async function applicationsWelcome() {
  return (await platformSwitches())?.applications !== false;
}
