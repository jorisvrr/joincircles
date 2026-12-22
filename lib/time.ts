/** Times are entered and shown in Amsterdam time, summer and winter, wherever the member's device is. */
export const ZONE = "Europe/Amsterdam";

const parts = new Intl.DateTimeFormat("sv-SE", {
  timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
/** "2027-03-28T19:30", as a date and time field wants it. */
export const toLocal = (iso: string) => parts.format(new Date(iso)).replace(" ", "T");

/** The moment meant by a date and time field, or null when it isn't one. */
export function fromLocal(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const wanted = Date.parse(value + ":00Z");
  if (Number.isNaN(wanted)) return null;
  /* Twice: the offset at the first guess can differ from the one that applies, around a clock change. */
  let at = wanted;
  for (let i = 0; i < 2; i++) at += wanted - Date.parse(toLocal(new Date(at).toISOString()) + ":00Z");
  return new Date(at);
}
