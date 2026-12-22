// Shared vocabulary and validation for the member platform. The database enforces the same rules
// (supabase/migrations/202612180001_platform.sql); these give members an answer before they submit.
import { z } from "zod";
import { countries, type CountryCode } from "./countries";
import type { Tables } from "./database.types";

export const communities = [
  ["business", "Business & entrepreneurship", [["founders", "Founders"], ["entrepreneurs", "Entrepreneurs"], ["investors", "Investors"], ["operators", "Operators"], ["executives", "Executives"]]],
  ["creative", "Creative & culture", [["creatives", "Creatives"], ["artists", "Artists"], ["designers", "Designers"], ["architects", "Architects"], ["photographers", "Photographers"], ["fashion", "Fashion"], ["musicians", "Musicians"], ["filmmakers", "Filmmakers"], ["writers", "Writers"]]],
  ["professional", "Technology & professional", [["developers", "Developers"], ["engineers", "Engineers"], ["technology", "Technology"], ["product_builders", "Product builders"], ["consultants", "Consultants"], ["finance", "Finance"], ["hospitality", "Hospitality"], ["independents", "Independents"]]],
] as const;
export const communityName: Record<string, string> = Object.fromEntries(
  communities.flatMap(([, , list]) => list.map(([slug, name]) => [slug, name])),
);
export const communitySlugs = Object.keys(communityName);

export const interests = [
  "Entrepreneurship", "Arts & culture", "Travel", "Technology", "Design", "Architecture", "Hospitality",
  "Sport & wellness", "Food & wine", "Fashion", "Music", "Film", "Investing", "Books",
] as const;

export const industries = [
  "Fashion", "Technology", "Design", "Art and culture", "Entrepreneurship", "Finance and investment",
  "Architecture", "Hospitality", "Music", "Media", "Other",
] as const;

export const openTo = {
  coffee: "Coffee", collaborators: "Collaborators", introductions: "Introductions", advising: "Advising",
  mentoring: "Mentoring", hiring: "Hiring", new_work: "New work", investing: "Investing",
  speaking: "Speaking", studio_visits: "Studio visits",
} as const;

export const audiences = { only_me: "Only me", connections: "Connections", members: "All members" } as const;
export const sections = {
  currently: "Current project", communities: "Communities", interests: "Interests", open_to: "Looking for",
  gatherings: "Gatherings", links: "Links",
} as const;

export const linkKinds = { website: "Website", linkedin: "LinkedIn", instagram: "Instagram", portfolio: "Portfolio" } as const;

export const gatheringCategories = {
  professional: "Professional", founders: "Founders", creative: "Creative", private_dinner: "Private dinner",
  coffee: "Coffee", sport: "Sport", cultural: "Cultural", social: "Social", travel: "Travel", other: "Other",
} as const;
export const gatheringVisibility = {
  invite_only: "Invite only", connections: "Your connections", communities: "Your communities", members: "All members",
} as const;

export const conciergeCategories = {
  dining: "Dining", stays: "Stays", experiences: "Experiences", chauffeur: "Chauffeur", aviation: "Aviation", other: "Something else",
} as const;
export const conciergeStatus = {
  submitted: "Submitted", under_review: "Under review", awaiting_member: "Awaiting your response",
  confirmed: "Confirmed", completed: "Completed", cancelled: "Cancelled",
} as const;

export const planKinds = {
  flight: "Flight", charter: "Charter", airport_service: "Airport service", transport: "Transport", dining: "Dining",
  stay: "Stay", experience: "Experience", arrangement: "Arrangement",
} as const;
export const planStatus = {
  saved: "Saved", draft: "Draft", submitted: "Submitted", pending: "Pending", confirmed: "Confirmed",
  completed: "Completed", cancelled: "Cancelled",
} as const;

export const reactions = ["👍", "❤️", "😂", "🙏", "👏"] as const;
export const reportReasons = {
  spam: "Spam", harassment: "Harassment", inappropriate: "Inappropriate", impersonation: "Impersonation",
  safety: "A safety concern", other: "Something else",
} as const;

// Handles -----------------------------------------------------------------------------------------

export const reservedHandles = new Set([
  "circles", "circlesapp", "concierge", "admin", "administrator", "support", "help", "helpdesk", "official",
  "staff", "team", "moderator", "mod", "security", "system", "root", "founder", "founders", "member", "members",
  "everyone", "here", "all", "me", "you", "null", "undefined", "joris",
]);

export function normaliseHandle(value: string) {
  return value.trim().replace(/^@/, "").toLowerCase();
}

/** The rule a handle breaks, or null. Mirrors MemberHandle.swift and the profiles check constraint. */
export function handleProblem(value: string) {
  const h = normaliseHandle(value);
  if (!h) return "Choose a username.";
  if (h.length > 30) return "At most 30 characters.";
  if (!/^[a-z0-9_.]+$/.test(h)) return "Letters, numbers, underscores and periods only.";
  if (h.startsWith(".") || h.endsWith(".")) return "A username can't start or end with a period.";
  if (h.includes("..")) return "No two periods in a row.";
  return null;
}

/** "Noor El Amrani" → "noor.elamrani", as on iOS. */
export function suggestHandle(fullName: string) {
  const parts = fullName
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "";
  const handle = parts.length === 1 ? parts[0] : parts[0] + "." + parts.slice(1).join("");
  return handle.slice(0, 30).replace(/\.$/, "");
}

/** Plain-language answer for handle_available(). */
export const handleAnswer: Record<string, string> = {
  available: "Available",
  yours: "This is your username",
  taken: "Already taken. Try another.",
  reserved: "That username is reserved.",
  format: "Letters, numbers, underscores and periods only.",
  periods: "No period at the start or end, and no two in a row.",
  unavailable: "Not available",
};

// Links ---------------------------------------------------------------------------------------------

/** https only, a real domain, no credentials or ports; LinkedIn and Instagram on their own hosts. */
export function checkLink(kind: keyof typeof linkKinds, raw: string) {
  const value = raw.trim();
  if (!value) return { error: null, url: "" };
  if (/^http:\/\//i.test(value)) return { error: "Use the https address." };
  const url = URL.parse(/^[a-z]+:\/\//i.test(value) ? value : "https://" + value);
  if (!url || url.protocol !== "https:") return { error: "Use an https address." };
  if (url.username || url.password || url.port) return { error: "That address isn't allowed." };
  const host = url.hostname.toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,24}$/.test(host) || /^[0-9.]+$/.test(host) || host.includes(".."))
    return { error: "That doesn't look like a website." };
  if (kind === "linkedin" && !/(^|\.)linkedin\.com$/.test(host)) return { error: "Use a linkedin.com address." };
  if (kind === "instagram" && !/(^|\.)instagram\.com$/.test(host)) return { error: "Use an instagram.com address." };
  const clean = "https://" + host + (url.pathname === "/" ? "" : url.pathname) + url.search;
  if (clean.length > 300 || /\s/.test(clean)) return { error: "That address is too long." };
  return { error: null, url: clean, host };
}

// Form schemas ----------------------------------------------------------------------------------

const text = (max: number) =>
  z.string().trim().max(max, `At most ${max} characters.`).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]*$/u, "Remove the unsupported characters.");
const list = (values: readonly string[], max: number, what: string) =>
  z.array(z.enum(values as [string, ...string[]])).max(max, `Choose up to ${max} ${what}.`);

/** The parts of a profile, each saved on its own while setting it up and together when editing it. */
export const profileParts = {
  name: z.object({
    first_name: text(60).min(1, "Add your first name."),
    last_name: text(60).min(1, "Add your last name."),
  }),
  place: z
    .object({
      city: text(100).min(1, "Add your city."),
      region: text(100),
      country: text(100),
      country_code: z.string().refine((c): c is CountryCode => c in countries, "Choose your country from the list."),
    })
    /* The name always follows from the code. */
    .transform((p) => ({ ...p, country: countries[p.country_code] })),
  work: z.object({
    headline: text(80).min(1, "Add what you do."),
    industry: z.union([z.literal(""), z.enum(industries)]),
    company: text(80),
    currently: text(400),
  }),
  about: z.object({ bio: text(600), looking_for: text(400), open_to: list(Object.keys(openTo), 10, "things") }),
  interests: z.object({
    communities: list(communitySlugs, 6, "communities"),
    interests: list(interests, 10, "interests"),
    specialties: text(330).transform((value, ctx) => {
      const all = [...new Set(value.split(",").map((t) => t.trim()).filter(Boolean))];
      if (all.length > 8) ctx.addIssue({ code: "custom", message: "At most eight specialties." });
      if (all.some((t) => t.length > 40)) ctx.addIssue({ code: "custom", message: "Keep each specialty under 40 characters." });
      return all;
    }),
  }),
  extras: z.object({ preferred_name: text(40), pronouns: text(40) }),
};
export type ProfilePart = keyof typeof profileParts;

/** What an Affiliate may add to their profile. All optional; nothing here is a claim Circles checks. */
export const affiliateSchema = z.object({
  organisation: text(120),
  services: text(600),
  expertise: text(400).transform((value, ctx) => {
    const all = [...new Set(value.split(",").map((t) => t.trim()).filter(Boolean))];
    if (all.length > 12) ctx.addIssue({ code: "custom", message: "At most twelve areas of expertise." });
    if (all.some((t) => t.length > 40)) ctx.addIssue({ code: "custom", message: "Keep each area under 40 characters." });
    return all;
  }),
  places: text(200),
  website: z.string().transform((value, ctx) => {
    const link = checkLink("website", value);
    if (link.error) ctx.addIssue({ code: "custom", message: link.error });
    return link.url ?? "";
  }),
  offer: text(800),
});

/** The fields of one part, read from a form. Checkbox groups arrive as lists. */
export function readPart<P extends ProfilePart>(part: P, form: FormData) {
  const many = new Set(["communities", "interests", "open_to"]);
  const shape: Record<ProfilePart, string[]> = {
    name: ["first_name", "last_name"],
    place: ["city", "region", "country", "country_code"],
    work: ["headline", "industry", "company", "currently"],
    about: ["bio", "looking_for", "open_to"],
    interests: ["communities", "interests", "specialties"],
    extras: ["preferred_name", "pronouns"],
  };
  const values = Object.fromEntries(
    shape[part].map((name) => [name, many.has(name) ? form.getAll(name).map(String) : String(form.get(name) ?? "")]),
  );
  return profileParts[part].safeParse(values) as z.ZodSafeParseResult<z.output<(typeof profileParts)[P]>>;
}

/** The links in a form, or the first thing wrong with them. */
export function readLinks(form: FormData): { error: string } | { links: { kind: string; url: string }[] } {
  const links: { kind: string; url: string }[] = [];
  for (const kind of Object.keys(linkKinds) as (keyof typeof linkKinds)[]) {
    const raw = String(form.get("link_" + kind) ?? "").trim();
    if (!raw) continue;
    /* Most people know their Instagram as a name, not an address. Names may contain periods. */
    const name = kind === "instagram" && /^@?[a-z0-9._]{1,30}$/i.test(raw) && !/instagram\.com$/i.test(raw);
    const checked = checkLink(kind, name ? "https://instagram.com/" + raw.replace(/^@/, "") : raw);
    if (checked.error) return { error: `${linkKinds[kind]}: ${checked.error}` };
    links.push({ kind, url: checked.url! });
  }
  return { links };
}

export const onboardingSteps = ["name", "photo", "place", "work", "about", "interests", "links", "preferences", "card"] as const;
export type OnboardingStep = (typeof onboardingSteps)[number];

/** The version of app/app/privacy that a new member confirms. Raise it whenever that text changes. */
export const MEMBER_NOTICE = "2026-12-22";

/** How far a profile has got, and the most useful thing to add next. */
export function completeness(p: Pick<Tables<"profiles">, "avatar_path" | "bio" | "currently" | "industry" | "interests" | "communities" | "looking_for" | "specialties" | "links">) {
  const parts: [done: boolean, next: string][] = [
    [!!p.avatar_path, "Add a photo"],
    [!!p.bio, "Introduce yourself in a few lines"],
    [!!p.currently, "Share your current project"],
    [!!p.looking_for, "Say what you're looking for"],
    [p.specialties.length > 0, "Add your specialties"],
    [p.interests.length > 0, "Choose your interests"],
    [p.communities.length > 0, "Join a community"],
    [!!p.industry, "Choose your industry"],
    [Array.isArray(p.links) && p.links.length > 0, "Add a link"],
  ];
  const done = parts.filter(([ok]) => ok).length;
  /* The name, username, place and profession are always there: everyone has started. */
  return { percent: Math.round(((done + 3) / (parts.length + 3)) * 100), next: parts.find(([ok]) => !ok)?.[1] };
}

/** What members can be notified about, each with its own switch. */
export const notificationKinds = {
  notify_connections: "Connection requests and answers",
  notify_messages: "Messages and message requests",
  notify_mentions: "When someone mentions you",
  notify_replies: "Replies to your posts",
  notify_gatherings: "Gatherings: invitations, answers and changes",
  notify_announcements: "News from Circles",
} as const;

export const feedbackKinds = {
  general: "General feedback", bug: "Something isn't working", idea: "An idea", usability: "Something is unclear",
} as const;

export const password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128)
  .regex(/[a-zA-Z]/, "Include a letter.")
  .regex(/[0-9]/, "Include a number.");

/** Only paths inside the platform may be used as a redirect target. */
export function safeNext(value: unknown, fallback = "/app/today") {
  return typeof value === "string" && /^\/app\/[a-z0-9/_@.-]*$/i.test(value) && !value.includes("..")
    ? value
    : fallback;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "·";
}

export function greeting(date = new Date(), timeZone = "Europe/Amsterdam") {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(date));
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
