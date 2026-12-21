import { checkLink, interests as allInterests } from "./platform";
import { countries, type CountryCode } from "./countries";

/** The answers in an application that a profile can start from. */
export type DraftAnswers = {
  fullName: string;
  role: string;
  industries: string[];
  projects: string;
  city: string;
  region: string;
  country: string;
  countryCode: string | null;
  website: string;
  linkedin: string;
  instagram: string;
};
export type Draft = {
  first_name: string;
  last_name: string;
  headline?: string;
  industry?: string;
  city?: string;
  region?: string;
  country?: string;
  country_code?: string;
  currently?: string;
  communities?: string[];
  interests?: string[];
  links?: { kind: string; url: string }[];
};

const community: Record<string, string> = {
  "Founder or business owner": "founders",
  "Creative or designer": "creatives",
  Investor: "investors",
  "Operator or professional": "operators",
  Artist: "artists",
  "Developer or product builder": "developers",
};
const interest: Record<string, string> = { "Art and culture": "Arts & culture", "Finance and investment": "Investing" };

export function splitName(fullName: string) {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  return { first_name: (words[0] ?? "").slice(0, 60), last_name: words.slice(1).join(" ").slice(0, 60) };
}
/** Shortens at a word, never in the middle of one. */
const upTo = (text: string, max: number) =>
  text.length <= max ? text : text.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";

/**
 * A first version of a member's profile, made from their application so they don't type it twice. Only
 * they see it until they finish setting up, and every part can be changed or left out.
 */
export function draft(a: DraftAnswers): Draft {
  const links = [
    { kind: "website" as const, raw: a.website.replace(/^http:/i, "https:") },
    { kind: "linkedin" as const, raw: a.linkedin.replace(/^http:/i, "https:") },
    { kind: "instagram" as const, raw: a.instagram && "https://instagram.com/" + a.instagram.replace(/^@/, "") },
  ].flatMap(({ kind, raw }) => {
    const { error, url } = checkLink(kind, raw);
    return !error && url ? [{ kind: kind as string, url }] : [];
  });
  const code = a.countryCode && a.countryCode in countries ? (a.countryCode as CountryCode) : undefined;
  return {
    ...splitName(a.fullName),
    headline: community[a.role] ? a.role : "",
    industry: a.industries[0] ?? "",
    /* Without a country from the list the place is asked again. */
    ...(code ? { city: a.city, region: a.region, country: countries[code], country_code: code } : {}),
    currently: upTo(a.projects, 400),
    communities: community[a.role] ? [community[a.role]] : [],
    interests: a.industries.map((i) => interest[i] ?? i).filter((i) => (allInterests as readonly string[]).includes(i)),
    links,
  };
}
