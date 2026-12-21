import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { elsewhere, viewer } from "@/lib/server/viewer";
import { signOut } from "@/lib/actions/auth";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Membership" };

export default async function Paused() {
  const v = await viewer();
  if (!v) redirect("/app");
  const place = elsewhere(v);
  if (place !== "/app/paused") redirect(place ?? "/app/today");
  const first = v.profile.first_name;
  const [title, text] =
    v.member.status === "suspended"
      ? ["Your membership is paused.", "While it's paused, you can't see or reach other members, and they can't see you. Circles will be in touch."]
      : !["active", "onboarding"].includes(v.member.status)
        ? ["This membership has ended.", "You no longer have access to Circles."]
        : v.settings.maintenance
          ? ["We'll be right back.", "Circles is being looked after for a moment. Everything you've shared is safe. Try again a little later."]
          : [`Almost time${first ? ", " + first : ""}.`, `Your membership is ready. Circles opens to all members ${site.launch}, and we'll write to you when it does.`];
  return (
    <>
      <h1>{title}</h1>
      <p className="lede">{text}</p>
      <form action={signOut}>
        <button className="btn block">Sign out</button>
      </form>
    </>
  );
}
