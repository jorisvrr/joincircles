import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { AvatarEditor } from "@/components/app/interactive";
import { ProfileFields } from "@/components/app/profile-fields";
import { requireMember } from "@/lib/server/viewer";
import { signed } from "@/lib/server/data";
import { updateProfile } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Edit profile" };

export default async function EditProfile() {
  const v = await requireMember("/app/account/profile");
  const avatar = await signed(v, "avatars", [v.profile.avatar_path]);
  return (
    <div className="page">
      <Head title="Edit profile" back={{ href: "/app/account", label: "Account" }} />
      <AvatarEditor name={v.profile.full_name} src={avatar.get(v.profile.avatar_path ?? "")} hasPhoto={!!v.profile.avatar_path} />
      <div style={{ height: 20 }} />
      <ActionForm action={updateProfile} submit="Save">
        <ProfileFields values={v.profile} />
        {v.member.designation === "founder" && <p className="footnote">Founder is part of your membership and doesn't change with your profile.</p>}
      </ActionForm>
    </div>
  );
}
