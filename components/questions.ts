import {
  roles,
  industries,
  travel,
  sources,
  benefits,
  type Field,
} from "@/lib/application";

/**
 * Screen order and wording of the application. Order is presentation only: every field,
 * its validation (lib/application.ts) and its database column are unchanged, so records
 * stay comparable across form version 1. Changing order bumps LAYOUT in draft.ts.
 */
export type Question = {
  title: string;
  hint: string;
  fields: Field[];
  choices?: readonly string[];
  multi?: boolean;
  /** Capsule chips instead of full-width rows. */
  chips?: boolean;
  optional?: boolean;
};
export const questions: Question[] = [
  {
    title: "What should we call you?",
    hint: "Your full name, as you’d introduce yourself.",
    fields: ["fullName"],
  },
  {
    title: "Where are you based?",
    hint: "The city you call home right now.",
    fields: ["city", "country"],
  },
  {
    title: "What best describes you?",
    hint: "Choose the one that feels closest.",
    fields: ["role"],
    choices: roles,
  },
  {
    title: "Which worlds do you move in?",
    hint: "Choose as many as you like.",
    fields: ["industries"],
    choices: industries,
    multi: true,
    chips: true,
  },
  {
    title: "What are you working on at the moment?",
    hint: "A company, a collection, a project or an idea you’re exploring.",
    fields: ["projects"],
  },
  {
    title: "Is there something you’ve made we should see?",
    hint: "A link, or a few words if it’s private or still in progress.",
    fields: ["website", "workNote"],
    optional: true,
  },
  {
    title: "Where can we find you online?",
    hint: "Only what you’d like us to see.",
    fields: ["instagram", "linkedin", "social"],
    optional: true,
  },
  {
    title: "How often do you travel?",
    hint: "A rough idea, for work and for pleasure.",
    fields: ["travel"],
    choices: travel,
  },
  {
    title: "How did you hear about Circles?",
    hint: "Think back to the first time.",
    fields: ["source", "referral"],
    choices: sources,
  },
  {
    title: "What brings you to Circles?",
    hint: "What would you like to find here?",
    fields: ["motivation"],
  },
  {
    title: "What would you value most?",
    hint: "Choose as many as you like.",
    fields: ["benefits"],
    choices: benefits,
    multi: true,
  },
  {
    title: "What could you bring to the network?",
    hint: "An interest, a skill or a perspective you’d share.",
    fields: ["contribution"],
  },
  {
    title: "Where should we reach you?",
    hint: "Only to contact you about your application.",
    fields: ["email", "whatsapp"],
  },
  {
    title: "Anything else you’d like us to know?",
    hint: "Optional. Please leave out sensitive personal details.",
    fields: ["comments"],
    optional: true,
  },
];

type Input = {
  label?: string;
  placeholder?: string;
  autoComplete?: string;
  type?: "url" | "tel" | "email";
  inputMode?: "url" | "tel" | "email" | "text";
  max?: number;
  optional?: boolean;
};
export const inputs: Partial<Record<Field, Input>> = {
  fullName: { label: "Full name", autoComplete: "name", max: 120 },
  /* City and country have their own component, places.tsx. */
  city: { label: "City", max: 100 },
  country: { label: "Country", max: 100 },
  website: { label: "Website or portfolio", type: "url", placeholder: "https://", max: 500 },
  workNote: { label: "Or a few words", placeholder: "Private, or still in progress", max: 240 },
  instagram: { label: "Instagram", placeholder: "@yourhandle", max: 31 },
  linkedin: { label: "LinkedIn", type: "url", placeholder: "https://linkedin.com/in/", max: 500 },
  social: { label: "Anywhere else", type: "url", placeholder: "https://", max: 500 },
  referral: {
    label: "Who referred you?",
    placeholder: "A name or referral code",
    max: 120,
    optional: true,
  },
  email: { label: "Email", autoComplete: "email", type: "email", max: 254 },
  whatsapp: {
    label: "WhatsApp",
    autoComplete: "tel",
    type: "tel",
    max: 32,
    optional: true,
    placeholder: "+31 6 12345678",
  },
};
/** Longer written answers use a text area; this is the shared limit. */
export const longText = 1200;

/** Editorial interludes shown once, after a question, never while editing from review. */
export type Interlude = { headline: string; detail: string };
export function interludeAfter(
  field: Field,
  answers: Record<Field, string | string[]>,
): Interlude | null {
  if (field === "fullName") {
    const first = firstName(String(answers.fullName));
    return first
      ? {
          headline: "Good to meet you, " + first + ".",
          detail: "A few questions about your work and what you’re looking for.",
        }
      : null;
  }
  if (field === "source" && answers.source === sources[0] && String(answers.referral).trim())
    return {
      headline: "You’re well connected.",
      detail: "A referral adds context. Every application is read the same way.",
    };
  return null;
}
export function firstName(full: string) {
  return full.trim().split(/\s+/)[0]?.slice(0, 40) ?? "";
}

/** The applicant’s own review groups answers the way they were asked. */
export const sections: { title: string; fields: Field[] }[] = [
  { title: "About you", fields: ["fullName", "city", "country", "role", "industries"] },
  {
    title: "Your work",
    fields: ["projects", "website", "workNote", "instagram", "linkedin", "social"],
  },
  {
    title: "Circles",
    fields: ["travel", "source", "referral", "motivation", "benefits", "contribution"],
  },
  { title: "Contact", fields: ["email", "whatsapp", "comments"] },
];
export const reviewLabels: Record<Field, string> = {
  fullName: "Name",
  city: "City",
  region: "Region",
  countryCode: "Country code",
  country: "Country",
  role: "Describes you",
  industries: "Worlds",
  projects: "Working on",
  website: "Link",
  workNote: "About the work",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  social: "Elsewhere",
  travel: "Travel",
  source: "Heard via",
  referral: "Referred by",
  motivation: "Looking for",
  benefits: "Would value",
  contribution: "Could bring",
  email: "Email",
  whatsapp: "WhatsApp",
  comments: "Anything else",
};
