import { FORM, NOTICE, keys, type Field } from "@/lib/application";

/**
 * The draft lives only in this tab’s session storage and expires 24 hours after the last
 * change. The key includes the form, notice and screen-order versions so an old draft can
 * never be restored onto a different set of questions.
 */
export const LAYOUT = 2;
const storageKey = "circles-" + FORM + "-" + NOTICE + "-" + LAYOUT;
const lifetime = 86_400_000;

export type Answers = Record<Field, string | string[]>;
export type Draft = {
  answers: Answers;
  step: number;
  editing: boolean;
  ack: boolean;
  marketing: boolean;
  id: string;
};
export const blank = Object.fromEntries(
  keys.map((k) => [k, k === "industries" || k === "benefits" ? [] : ""]),
) as Answers;

function valid(saved: unknown, last: number): saved is Draft & { expires: number } {
  if (!saved || typeof saved !== "object") return false;
  const s = saved as Record<string, unknown>;
  const answers = s.answers as Record<string, unknown> | undefined;
  return (
    typeof s.expires === "number" &&
    s.expires > Date.now() &&
    Number.isInteger(s.step) &&
    (s.step as number) >= 0 &&
    (s.step as number) <= last &&
    !!answers &&
    typeof answers === "object" &&
    keys.every((k) =>
      Array.isArray(blank[k])
        ? Array.isArray(answers[k]) &&
          (answers[k] as unknown[]).every((v) => typeof v === "string")
        : typeof answers[k] === "string",
    )
  );
}

export function loadDraft(last: number): Draft | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    /* A draft from before a field existed still counts; the new field starts empty. */
    if (saved?.answers) saved.answers = { ...blank, ...saved.answers };
    if (valid(saved, last))
      return {
        answers: saved.answers,
        step: saved.step,
        editing: saved.editing === true,
        ack: saved.ack === true,
        marketing: saved.marketing === true,
        id: typeof saved.id === "string" ? saved.id : "",
      };
    sessionStorage.removeItem(storageKey);
  } catch {
    /* Storage may be disabled in an embedded browser; React state still holds the answers. */
  }
  return null;
}
export function saveDraft(draft: Draft) {
  try {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({ ...draft, expires: Date.now() + lifetime }),
    );
  } catch {}
}
export function clearDraft() {
  try {
    sessionStorage.removeItem(storageKey);
  } catch {}
}
export function hasDraft() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    return !!saved && saved.expires > Date.now() && saved.step >= 0;
  } catch {
    return false;
  }
}
