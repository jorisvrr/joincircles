/** How place names are compared: without accents, capitals, spaces or punctuation. */
const letters = { ß: "ss", ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i", ħ: "h", ə: "e" };
export function fold(text) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/[ßøæœłđðþıħə]/g, (c) => letters[c]);
}
/** The file that holds a name: its first two letters, or for other scripts one of 64 by first character. */
export function shard(key) {
  const start = key.slice(0, 2);
  return /^[a-z]{2}$/.test(start) ? start : "u" + ((key.codePointAt(0) ?? 0) % 64);
}
