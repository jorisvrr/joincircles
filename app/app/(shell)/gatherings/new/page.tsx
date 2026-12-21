import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { GatheringFields } from "@/components/app/gathering-form";
import { requireMember } from "@/lib/server/viewer";
import { createGathering } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Create a gathering" };

export default async function NewGathering() {
  await requireMember("/app/gatherings/new");
  return (
    <div className="page">
      <Head title="Create a gathering" back={{ href: "/app/gatherings", label: "Gatherings" }} />
      <ActionForm action={createGathering} submit="Publish" pending="Publishing…">
        <GatheringFields />
      </ActionForm>
    </div>
  );
}
