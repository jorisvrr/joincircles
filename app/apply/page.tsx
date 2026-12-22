import type { Metadata } from "next";
import { connection } from "next/server";
import { Visits } from "@/components/visits";
import { Wizard } from "@/components/wizard";
import { environment, intake } from "@/lib/server/config";
import { applicationsWelcome } from "@/lib/server/switches";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Apply for membership — " + site.title,
  description:
    "Membership is by application. Tell us who you are, what you’re working on and what you hope to find.",
  alternates: { canonical: "/apply" },
};
export default async function Apply() {
  await connection();
  /* If the switch can't be read the form still opens: sending it checks again. */
  const mode = intake();
  const welcome = mode === "closed" || (await applicationsWelcome().catch(() => true));
  return (
    <>
      <Wizard mode={welcome ? mode : "closed"} production={environment() === "production"} />
      <Visits />
    </>
  );
}
