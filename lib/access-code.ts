/** The code in an invitation. No letters or digits that look alike; ten of them is 2^49 possibilities. */
export const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE = 10;

/** Accepts a code however it was typed: lower case, with spaces or dashes. */
export const normaliseCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const validCode = (value: string) => value.length === CODE && [...value].every((c) => alphabet.includes(c));
export const showCode = (value: string) => value.slice(0, 5) + " " + value.slice(5);
