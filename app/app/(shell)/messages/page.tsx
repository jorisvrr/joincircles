import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChooseOne } from "@/components/app/inbox";

export const metadata: Metadata = { title: "Messages" };

/** The list itself lives in the layout. Here, on a wide screen, is the empty right-hand side. */
export default async function Messages({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  if ((await searchParams).archived) redirect("/app/messages/archived");
  return <ChooseOne />;
}

