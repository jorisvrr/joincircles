import type { Metadata } from "next";
import { ActionForm } from "@/components/app/form";
import { AvatarEditor } from "@/components/app/interactive";
import { LiveProvider } from "@/components/app/live";
import { MemberCard } from "@/components/app/member-card";
import { NotificationFields } from "@/components/app/preferences";
import { AboutFields, InterestFields, LinkFields, NameFields, PlaceInput, WorkFields } from "@/components/app/profile-fields";
import { Icon } from "@/components/app/icons";
import { saveStep } from "@/lib/actions/onboarding";
import { signOut } from "@/lib/actions/auth";
import { platform } from "@/lib/server/platform";
import { requireOnboarding } from "@/lib/server/viewer";
import { signed } from "@/lib/server/data";
import { audiences, onboardingSteps, type OnboardingStep } from "@/lib/platform";

export const metadata: Metadata = { title: "Your profile" };

const copy: Record<OnboardingStep, [title: string, lede: string]> = {
  name: ["Good to meet you.", "This is how other members will know you."],
  photo: ["A photo of you", "Members recognise a face sooner than a name. You can also add one later."],
  place: ["Where do you live?", "Members nearby will find you more easily. Only your city and country are shown."],
  work: ["What do you do?", "Only your profession is needed. The rest is up to you."],
  about: ["In your own words", "Everything here is optional, and you can change it whenever you like."],
  interests: ["What draws you in?", "Members can find you by what you know and enjoy. All optional."],
  links: ["Find you elsewhere", "Optional. Links appear on your profile, for the people you choose."],
  preferences: ["On your terms", "Who can find you, who can write to you, and what we tell you about."],
  card: ["You're in.", "Your membership card. It lives in your account."],
};

export default async function Welcome({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const v = await requireOnboarding();
  const reached = Math.max(0, onboardingSteps.indexOf(v.member.onboarding_step as OnboardingStep));
  const asked = onboardingSteps.indexOf((await searchParams).step as OnboardingStep);
  /* Back to anything already done; never past the first step that isn't. */
  const at = asked >= 0 ? Math.min(asked, reached) : reached;
  const step = onboardingSteps[at];
  const [title, lede] = copy[step];
  const p = v.profile;
  const { url, key } = platform()!;
  const photo = p.avatar_path ? (await signed(v, "avatars", [p.avatar_path])).get(p.avatar_path) : undefined;
  const { data: settings } = step === "preferences" ? await v.supabase.from("member_settings").select("*").maybeSingle() : { data: null };
  return (
    <div className="wide-panel onboarding" key={step}>
      <nav className="progress" aria-label="Setting up your profile">
        {at > 0 ? (
          <a className="round" href={"/app/welcome?step=" + onboardingSteps[at - 1]} aria-label="Back">
            <Icon name="back" />
          </a>
        ) : (
          <span className="round" aria-hidden="true" style={{ visibility: "hidden" }} />
        )}
        <span role="progressbar" aria-label={`Step ${at + 1} of ${onboardingSteps.length}`} aria-valuemin={1} aria-valuenow={at + 1} aria-valuemax={onboardingSteps.length}>
          <i style={{ width: ((at + 1) / onboardingSteps.length) * 100 + "%" }} />
        </span>
        <form action={signOut}>
          <button className="btn plain small">Later</button>
        </form>
      </nav>
      <h1>{title}</h1>
      <p className="lede">{lede}</p>
      {step === "photo" && (
        <LiveProvider url={url} publishableKey={key} me={v.id} unread={{ notifications: false, messages: false }}>
          <AvatarEditor name={p.full_name} src={photo} hasPhoto={!!p.avatar_path} />
        </LiveProvider>
      )}
      <ActionForm
        action={saveStep.bind(null, step)}
        submit={step === "card" ? "Enter Circles" : "Continue"}
        pending={step === "card" ? "Opening Circles…" : "Saving…"}
      >
        {step === "name" && <NameFields values={p} />}
        {step === "place" && <PlaceInput values={p} />}
        {step === "work" && <WorkFields values={p} />}
        {step === "about" && <AboutFields values={p} />}
        {step === "interests" && <InterestFields values={p} />}
        {step === "links" && <LinkFields values={p} />}
        {step === "preferences" && (
          <>
            <label className="field">
              <span>Who can find your profile</span>
              <select name="visibility" defaultValue={p.visibility}>
                {Object.entries(audiences).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <small className="hint">You can set each part of your profile separately in Account.</small>
            </label>
            <NotificationFields settings={settings} />
          </>
        )}
        {step === "card" && (
          <MemberCard name={p.full_name} city={p.city} number={v.member.number} founder={v.member.designation === "founder"} since={null} />
        )}
      </ActionForm>
      {step === "name" && <p className="footnote quiet">Some of this comes from your application. Change anything you like. You can stop at any point and carry on later.</p>}
    </div>
  );
}
