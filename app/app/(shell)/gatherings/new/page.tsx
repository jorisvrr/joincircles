import type { Metadata } from "next";
import { Head, Resting } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { GatheringFields } from "@/components/app/gathering-form";
import { requireMember } from "@/lib/server/viewer";
import { createGathering } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Create a gathering" };

export default async function NewGathering() {
  const v = await requireMember("/app/gatherings/new");
  if (!v.settings.gatherings) return <Resting title="Gatherings" icon="calendar">Gatherings are switched off just now. Nothing has been cancelled.</Resting>;
  return (
    <div className="page">
      <Head title="Create a gathering" back={{ href: "/app/gatherings", label: "Gatherings" }} />
      <ActionForm action={createGathering} submit="Publish" pending="Publishing…">
        <GatheringFields />
      </ActionForm>
    </div>
  );
}
