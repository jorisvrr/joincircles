/** Invitation links, shared by the server and the pages. Nothing here is secret. */

/** The token in a link: 32 random bytes in base64url, so 43 characters and 256 bits. */
export const validToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);

/** The code that confirms an address: six digits, however they were typed or pasted. */
export const CODE_MINUTES = 15;
export const digits = (value: string) => value.replace(/\D/g, "").slice(0, 6);
export const validDigits = (value: string) => /^\d{6}$/.test(value);

/** How long a new link works, in days, offered in the review room. */
export const linkDays = [1, 3, 7, 14, 30] as const;

/** An address shown to whoever holds the link, without giving it away: a•••e@example.com. */
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  const user = email.slice(0, at);
  return user[0] + "•••" + (user.length > 2 ? user[user.length - 1] : "") + email.slice(at);
}

/** What the link's page says when it can't be used. */
export const unusable = {
  invalid: ["This link doesn’t work.", "It may be incomplete, or a newer link may have replaced it. Ask the person who invited you for a new one."],
  expired: ["This invitation has expired.", "Invitations work for a limited time. Ask the person who invited you for a new link."],
  revoked: ["This invitation was withdrawn.", "It can no longer be used. If you think that’s a mistake, ask the person who invited you."],
  redeemed: ["This invitation has been used.", "Each invitation opens one membership, and this one has been accepted. If it was you, sign in."],
  closed: ["Invitations are paused.", "Circles isn’t taking anyone in at the moment. Your link keeps working until it expires: try again later."],
} as const;
export type Unusable = keyof typeof unusable;
