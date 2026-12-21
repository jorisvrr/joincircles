import { z } from "zod";
import { alsoKnownAs, codes, countries, type CountryCode } from "./countries";
import { fold } from "./fold.mjs";

export const FORM = 1;
export const NOTICE = "2026-12-22";
/** The one before it stays valid, for people who had the form open when the notice changed. */
const notices = ["2026-12-21", NOTICE] as const;
export const statuses = [
  "Received",
  "Under review",
  "Waitlisted",
  "Approved",
  "Declined",
] as const;
export const roles = [
  "Founder or business owner",
  "Creative or designer",
  "Investor",
  "Operator or professional",
  "Artist",
  "Developer or product builder",
  "Building something new",
  "Other",
] as const;
export const industries = [
  "Fashion",
  "Technology",
  "Design",
  "Art and culture",
  "Entrepreneurship",
  "Finance and investment",
  "Architecture",
  "Hospitality",
  "Music",
  "Media",
  "Other",
] as const;
export const travel = [
  "Occasionally",
  "1–2 times a year",
  "3–5 times a year",
  "6–10 times a year",
  "Frequently",
  "Prefer not to answer",
] as const;
export const sources = [
  "Referred by someone",
  "Instagram",
  "An event or gathering",
  "A friend or colleague",
  "Other",
] as const;
export const benefits = [
  "Meaningful introductions",
  "Business opportunities and collaborations",
  "Private gatherings",
  "Access to trusted services",
  "Travel and transportation",
  "Dining and experiences",
  "Finding clients or partners",
  "Meeting people with shared interests",
] as const;

const text = (max = 1200) =>
  z
    .string()
    .trim()
    .max(max, "Please shorten your answer.")
    .regex(
      /^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]*$/u,
      "Please remove unsupported characters.",
    );
const required = (max?: number) => text(max).min(1, "Please fill this in.");
const link = text(500).refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return (
      /^https?:\/\//i.test(value) &&
      !/[\s\\]/.test(value) &&
      !url.username &&
      !url.password &&
      url.hostname.includes(".")
    );
  } catch {
    return false;
  }
}, "Include a full link starting with https://");
const distinct = (list: string[]) => new Set(list).size === list.length;
const choose = { error: "Choose an option to continue." };
export const fields = {
  role: z.enum(roles, choose),
  industries: z
    .array(z.enum(industries))
    .min(1, "Select at least one world.")
    .max(industries.length)
    .refine(distinct),
  projects: required(),
  website: link,
  workNote: text(240),
  fullName: required(120),
  instagram: text(40).regex(
    /^@?[a-zA-Z0-9._]{0,30}$/,
    "Use an Instagram handle, for example @studio.",
  ),
  linkedin: link,
  social: link,
  city: required(100),
  /* Only where the same country has another city by this name. Never asked, so never required. */
  region: text(100).default(""),
  country: required(100),
  /* Empty only from a form that was opened before the country became a list. */
  countryCode: z.union([z.literal(""), z.enum(codes)], "Choose a country from the list.").default(""),
  travel: z.enum(travel, choose),
  source: z.enum(sources, choose),
  referral: text(120),
  motivation: required(),
  benefits: z
    .array(z.enum(benefits))
    .min(1, "Select at least one interest.")
    .max(benefits.length)
    .refine(distinct),
  contribution: required(),
  email: text(254).toLowerCase().pipe(z.email("Enter a valid email address.")),
  whatsapp: text(32)
    .transform((v) => v.replace(/[ ().-]/g, ""))
    .pipe(
      z
        .string()
        .regex(
          /^(?:\+[1-9]\d{6,14})?$/,
          "Include your country code, for example +31 6 12345678.",
        ),
    ),
  comments: text(),
};
export type Field = keyof typeof fields;
/** The ISO code for a country written as we, or most people, write it. */
export function countryCode(name: string): CountryCode | "" {
  const key = fold(name);
  return codes.find((code) => [countries[code], ...(alsoKnownAs[code] ?? [])].some((known) => fold(known) === key)) ?? "";
}
export const answersSchema = z
  .strictObject(fields)
  .refine(
    (v) => v.source === sources[0] || !v.referral,
    "Remove the referral.",
  )
  /* The code and the name always say the same. */
  .transform((v) => {
    const code = v.countryCode || countryCode(v.country);
    return { ...v, countryCode: code, country: code ? countries[code] : v.country };
  });
export type Answers = z.output<typeof answersSchema>;
export const submission = z.strictObject({
  answers: answersSchema,
  acknowledged: z.literal(true),
  marketing: z.boolean(),
  formVersion: z.literal(FORM),
  noticeVersion: z.enum(notices),
  requestId: z.uuid(),
  companyFax: z.literal(""),
});
export type Submission = z.output<typeof submission>;
export const labels: Record<Field, string> = {
  role: "Profession",
  industries: "Industries",
  projects: "Current work",
  website: "Website or portfolio",
  workNote: "About the work",
  fullName: "Full name",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  social: "Other profile",
  city: "City",
  region: "Region",
  countryCode: "Country code",
  country: "Country",
  travel: "Travel",
  source: "Discovery",
  referral: "Referrer or code",
  motivation: "Motivation",
  benefits: "Interests",
  contribution: "Contribution",
  email: "Email",
  whatsapp: "WhatsApp",
  comments: "Anything else",
};
export const keys = Object.keys(fields) as Field[];
export function display(value: unknown) {
  return Array.isArray(value) ? value.join(", ") : String(value ?? "");
}
