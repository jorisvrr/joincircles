import {
  roles,
  industries,
  travel,
  sources,
  benefits,
  type Field,
} from "@/lib/application";
export type Question = {
  title: string;
  hint: string;
  fields: Field[];
  choices?: readonly string[];
  multi?: boolean;
  optional?: boolean;
};
export const questions: Question[] = [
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
  },
  {
    title: "What are you working on at the moment?",
    hint: "Tell us a little about your work, a project or an idea you’re exploring.",
    fields: ["projects"],
  },
  {
    title: "Is there something you’ve built we should see?",
    hint: "Share a link or a few words if it’s private or still in progress. Both are optional.",
    fields: ["website", "workNote"],
    optional: true,
  },
  {
    title: "What should we call you?",
    hint: "Your full name, as you’d introduce yourself.",
    fields: ["fullName"],
  },
  {
    title: "Where can we find you online?",
    hint: "Only share what you’d like us to see. These are all optional.",
    fields: ["instagram", "linkedin", "social"],
    optional: true,
  },
  {
    title: "Where are you based?",
    hint: "The place you call home right now.",
    fields: ["city", "country"],
  },
  {
    title: "How often do you travel?",
    hint: "A rough idea, for work and for pleasure.",
    fields: ["travel"],
    choices: travel,
  },
  {
    title: "How did you hear about Circles?",
    hint: "Think back to the first time you heard about us.",
    fields: ["source", "referral"],
    choices: sources,
  },
  {
    title: "What brings you to Circles?",
    hint: "What would you like to find here?",
    fields: ["motivation"],
  },
  {
    title: "What would you find most valuable?",
    hint: "Choose as many as you like.",
    fields: ["benefits"],
    choices: benefits,
    multi: true,
  },
  {
    title: "What could you bring to the network?",
    hint: "An interest, a skill or a perspective you’d like to share.",
    fields: ["contribution"],
  },
  {
    title: "Where should we reach you?",
    hint: "We’ll use these details to contact you about your application.",
    fields: ["email", "whatsapp"],
  },
  {
    title: "Anything else you’d like us to know?",
    hint: "This is optional. Please leave out sensitive personal details.",
    fields: ["comments"],
    optional: true,
  },
];
type Input = {
  placeholder?: string;
  autoComplete?: string;
  type?: "url" | "tel" | "email";
  max?: number;
  optional?: boolean;
};
export const inputs: Partial<Record<Field, Input>> = {
  website: { type: "url", placeholder: "https://", max: 500 },
  workNote: { placeholder: "A short note", max: 240 },
  instagram: { placeholder: "@yourhandle", max: 31 },
  linkedin: { type: "url", placeholder: "https://", max: 500 },
  social: { type: "url", placeholder: "https://", max: 500 },
  fullName: { autoComplete: "name", max: 120 },
  city: { autoComplete: "address-level2", max: 100 },
  country: { autoComplete: "country-name", max: 100 },
  referral: { max: 120, optional: true },
  email: { autoComplete: "email", type: "email", max: 254 },
  whatsapp: {
    autoComplete: "tel",
    type: "tel",
    max: 32,
    optional: true,
    placeholder: "+31 6 12345678",
  },
};
