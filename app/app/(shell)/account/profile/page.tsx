import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { AvatarEditor } from "@/components/app/interactive";
import { ProfileFields } from "@/components/app/profile-fields";
import { requireMember } from "@/lib/server/viewer";
import { signed } from "@/lib/server/data";
import { saveAffiliate, updateProfile } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Edit profile" };

export default async function EditProfile() {
  const v = await requireMember("/app/account/profile");
  const affiliate = v.member.designation === "affiliate";
  const [avatar, partner] = await Promise.all([
    signed(v, "avatars", [v.profile.avatar_path]),
    affiliate ? v.supabase.from("affiliate_profiles").select("*").eq("member_id", v.id).maybeSingle() : null,
  ]);
  const a = partner?.data;
  return (
    <div className="page">
      <Head title="Edit profile" back={{ href: "/app/account", label: "Account" }} />
      <AvatarEditor name={v.profile.full_name} src={avatar.get(v.profile.avatar_path ?? "")} hasPhoto={!!v.profile.avatar_path} />
      <div style={{ height: 20 }} />
      <ActionForm action={updateProfile} submit="Save">
        <ProfileFields values={v.profile} />
        {v.member.designation === "founder" && <p className="footnote">Founder is part of your membership and doesn&apos;t change with your profile.</p>}
        {affiliate && <p className="footnote">Affiliate is set by Circles and doesn&apos;t change with your profile.</p>}
      </ActionForm>
      {affiliate && (
        <section className="section" aria-labelledby="affiliate-title">
          <h2 id="affiliate-title">As a Circles Affiliate</h2>
          <p className="footnote">Optional. Shown on your profile to members who can see it. Leave a field empty to hide it.</p>
          <ActionForm action={saveAffiliate} submit="Save Affiliate details">
            <label className="field">
              <span>Organisation</span>
              <input name="organisation" defaultValue={a?.organisation ?? ""} maxLength={120} autoComplete="organization" />
            </label>
            <label className="field">
              <span>Services</span>
              <textarea name="services" defaultValue={a?.services ?? ""} maxLength={600} rows={3} />
            </label>
            <label className="field">
              <span>Areas of expertise</span>
              <input name="expertise" defaultValue={(a?.expertise ?? []).join(", ")} maxLength={400} />
              <small className="hint">Separate with commas. Up to twelve.</small>
            </label>
            <label className="field">
              <span>Cities and countries</span>
              <input name="places" defaultValue={a?.places ?? ""} maxLength={200} />
            </label>
            <label className="field">
              <span>Website</span>
              <input name="website" type="url" inputMode="url" defaultValue={a?.website ?? ""} placeholder="https://" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            </label>
            <label className="field">
              <span>What you offer Circles members</span>
              <textarea name="offer" defaultValue={a?.offer ?? ""} maxLength={800} rows={4} />
            </label>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
