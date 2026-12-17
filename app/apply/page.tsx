import { Wizard } from "@/components/wizard";
import { intake } from "@/lib/server/config";
import { connection } from "next/server";
export default async function Apply() {
  await connection();
  return <Wizard mode={intake()} />;
}
