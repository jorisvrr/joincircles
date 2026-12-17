import type { Metadata } from "next";
import { ActionForm } from "@/components/app/form";
import { ProfileFields } from "@/components/app/profile-fields";
import { completeProfile } from "@/lib/actions/auth";
import { requireStatus } from "@/lib/server/viewer";

export const metadata: Metadata = { title: "Your profile" };

export default async function Welcome() {
  const v = await requireStatus("onboarding");
  return (
    <div className="wide-panel" style={{ margin: "0 auto" }}>
      <h1>Good to meet you.</h1>
      <p className="lede">
        This is how other members will know you. Each part has its own audience, which you can change later in Account.
      </p>
      <ActionForm action={completeProfile} submit="Enter Circles" pending="Opening Circles…">
        <ProfileFields values={v.profile} />
      </ActionForm>
    </div>
  );
}
