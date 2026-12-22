import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { requireMember } from "@/lib/server/viewer";
import { updatePrivacy } from "@/lib/actions/member";
import { audiences, sections } from "@/lib/platform";

export const metadata: Metadata = { title: "Profile privacy" };

export default async function Privacy() {
  const v = await requireMember("/app/account/privacy");
  const p = v.profile;
  const current: Record<string, string> = {
    currently: p.show_currently, communities: p.show_communities, interests: p.show_interests,
    open_to: p.show_open_to, gatherings: p.show_gatherings, links: p.show_links,
  };
  return (
    <div className="page">
      <Head title="Profile privacy" back={{ href: "/app/account", label: "Account" }} />
      <ActionForm action={updatePrivacy} submit="Save">
        <label className="field">
          <span>Who can find you</span>
          <select name="visibility" defaultValue={p.visibility}>
            {Object.entries(audiences).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <small className="hint">“Only me” hides your profile from the directory, search, posts and invitation lists.</small>
        </label>
        <p className="list-label" style={{ margin: "8px 4px 0" }}>Each part of your profile</p>
        {Object.entries(sections).map(([key, label]) => (
          <label className="field" key={key}>
            <span>{label}</span>
            <select name={"show_" + key} defaultValue={current[key]}>
              {Object.entries(audiences).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        ))}
        <p className="footnote">Your name, photo, headline and city are shown to anyone who can see your profile. Circles never shows who viewed a profile, and doesn't count connections.</p>
      </ActionForm>
    </div>
  );
}
