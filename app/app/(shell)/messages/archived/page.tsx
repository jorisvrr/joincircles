import type { Metadata } from "next";
import { ChooseOne } from "@/components/app/inbox";

export const metadata: Metadata = { title: "Archived conversations" };

export default function Archived() {
  return <ChooseOne />;
}
