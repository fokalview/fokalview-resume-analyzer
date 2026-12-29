// Resume writer codes look like SIQ-ABCD-EFGH-JKMN: 12 random characters from an
// alphabet without look-alikes (no I, L, O, 0 or 1), about 59 bits of randomness.
// The database keeps only a hash of each code, so a code is shown once, when it is made.
export const WRITER_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 12;
const PREFIX = "SIQ";

export function generateWriterCode() {
  const characters = [];
  // Rejection sampling keeps every character equally likely.
  const limit = 256 - (256 % WRITER_CODE_ALPHABET.length);
  while (characters.length < CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(CODE_LENGTH * 2))) {
      if (byte < limit && characters.length < CODE_LENGTH) characters.push(WRITER_CODE_ALPHABET[byte % WRITER_CODE_ALPHABET.length]);
    }
  }
  const body = characters.join("");
  return `${PREFIX}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8)}`;
}

// Accepts the code however it was typed (any case, with or without the SIQ prefix,
// dashes or spaces). Returns the 12-character body, or "" when it cannot be a code.
export function normalizeWriterCode(value) {
  if (typeof value !== "string") return "";
  let body = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  // The alphabet has no I, so a body can never start with the SIQ prefix itself.
  if (body.length === CODE_LENGTH + PREFIX.length && body.startsWith(PREFIX)) body = body.slice(PREFIX.length);
  if (body.length !== CODE_LENGTH) return "";
  for (const character of body) if (!WRITER_CODE_ALPHABET.includes(character)) return "";
  return body;
}

export function hashWriterCode(body) {
  return sha256Hex(`sagittaiq-writer-code:${body}`);
}

export function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function hashWriterEmail(email) {
  return sha256Hex(`sagittaiq-writer-email:${normalizeEmail(email)}`);
}

// "mikal@fokalview.com" -> "mi•••@fokalview.com": enough for the admin to recognize.
export function maskEmail(email) {
  const [local, domain] = normalizeEmail(email).split("@");
  if (!local || !domain) return "";
  return `${local.slice(0, 2)}•••@${domain}`;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
