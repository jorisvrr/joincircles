import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { AvatarEditor } from "@/components/app/interactive";
import { ProfileFields } from "@/components/app/profile-fields";
import { requireMember } from "@/lib/server/viewer";
import { signed } from "@/lib/server/data";
import { updateProfile } from "@/lib/actions/member";
import { linkKinds } from "@/lib/platform";

export const metadata: Metadata = { title: "Edit profile" };

export default async function EditProfile() {
  const v = await requireMember("/app/account/profile");
  const avatar = await signed(v, "avatars", [v.profile.avatar_path]);
  const links = new Map((v.profile.links as { kind: string; url: string }[]).map((l) => [l.kind, l.url]));
  return (
    <div className="page">
      <Head title="Edit profile" back={{ href: "/app/account", label: "Account" }} />
      <AvatarEditor name={v.profile.full_name} src={avatar.get(v.profile.avatar_path ?? "")} hasPhoto={!!v.profile.avatar_path} />
      <div style={{ height: 20 }} />
      <ActionForm action={updateProfile} submit="Save">
        <ProfileFields values={v.profile} full />
        <fieldset className="field">
          <legend>Links</legend>
          <div className="stack">
            {Object.entries(linkKinds).map(([kind, label]) => (
              <label className="field" key={kind}>
                <span>{label}</span>
                <input name={"link_" + kind} type="url" inputMode="url" defaultValue={links.get(kind) ?? ""} autoCapitalize="none" spellCheck={false} placeholder={kind === "linkedin" ? "https://linkedin.com/in/…" : kind === "instagram" ? "https://instagram.com/…" : "https://"} />
              </label>
            ))}
          </div>
          <small className="hint">https only. A link shows on your profile by its site name, so where it goes is never disguised.</small>
        </fieldset>
        {v.member.designation === "founder" && <p className="footnote">Your Founder designation is part of your membership and doesn't change with your communities.</p>}
      </ActionForm>
    </div>
  );
}
