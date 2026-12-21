import "server-only";
import { inspect, type Problem, type Vitals } from "../problems";
import { upkeepGaps } from "./config";
import { db } from "./database";
import { platform } from "./platform";

export type Health = { gaps: string[]; problems: Problem[]; checked: string | null; backup: string | null };
/** Backups and monitoring: settings still needed, problems found, and when it last worked. */
export async function health(): Promise<Health> {
  const [{ v }] = await db()<{ v: Vitals }[]>`select intake.vitals() as v`;
  if (platform()) v.platform = (await db()`select admin.vitals() as m`)[0].m;
  const gaps = upkeepGaps();
  return {
    gaps,
    problems: gaps.length ? [] : inspect(v),
    checked: v.tasks.check?.done ?? null,
    backup: v.tasks.backup?.done ?? null,
  };
}
