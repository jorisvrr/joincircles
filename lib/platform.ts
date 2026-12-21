// Shared vocabulary and validation for the member platform. The database enforces the same rules
// (supabase/migrations/202612180001_platform.sql); these give members an answer before they submit.
import { z } from "zod";

export const communities = [
  ["business", "Business & entrepreneurship", [["founders", "Founders"], ["entrepreneurs", "Entrepreneurs"], ["investors", "Investors"], ["operators", "Operators"], ["executives", "Executives"]]],
  ["creative", "Creative & culture", [["creatives", "Creatives"], ["artists", "Artists"], ["designers", "Designers"], ["architects", "Architects"], ["photographers", "Photographers"], ["fashion", "Fashion"], ["musicians", "Musicians"], ["filmmakers", "Filmmakers"], ["writers", "Writers"]]],
  ["professional", "Technology & professional", [["engineers", "Engineers"], ["technology", "Technology"], ["product_builders", "Product builders"], ["consultants", "Consultants"], ["finance", "Finance"], ["hospitality", "Hospitality"], ["independents", "Independents"]]],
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
  currently: "Currently", communities: "Communities", interests: "Interests", open_to: "Open to",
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
  if (!h) return "Choose a handle.";
  if (h.length > 30) return "At most 30 characters.";
  if (!/^[a-z0-9_.]+$/.test(h)) return "Letters, numbers, underscores and periods only.";
  if (h.startsWith(".") || h.endsWith(".")) return "A handle can't start or end with a period.";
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
  yours: "This is your handle",
  taken: "Already taken. Try another.",
  reserved: "That handle is reserved.",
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

const text = (max: number) => z.string().trim().max(max);
export const profileForm = z.object({
  full_name: text(120).min(1, "Add your name."),
  preferred_name: text(40),
  pronouns: text(40),
  headline: text(80),
  company: text(80),
  industry: z.union([z.literal(""), z.enum(industries)]),
  city: text(80),
  country: text(80),
  bio: text(600),
  currently: text(400),
  communities: z.array(z.enum(communitySlugs as [string, ...string[]])).max(6, "Choose up to six communities."),
  interests: z.array(z.enum(interests)).max(10, "Choose up to ten interests."),
  open_to: z.array(z.enum(Object.keys(openTo) as [keyof typeof openTo])),
});

export const password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128)
  .regex(/[a-zA-Z]/, "Include a letter.")
  .regex(/[0-9]/, "Include a number.");

/** Only paths inside the platform may be used as a redirect target. */
export function safeNext(value: unknown, fallback = "/app/today") {
  return typeof value === "string" && /^\/[a-z0-9/_@.-]*$/i.test(value) && !value.startsWith("//")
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
