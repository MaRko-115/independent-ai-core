import { createHash } from "node:crypto";

const SHA256 = /^[a-f0-9]{64}$/i;
const PRIVACY = new Set(["public", "owner-private", "sensitive"]);
const TRUST = new Set(["unverified", "community", "official", "owner-reviewed"]);
const MAX_CLAIMS = 30;
const MAX_TEXT = 2000;
const ISO_WITH_ZONE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;

function boundedText(value, field, max = MAX_TEXT) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > max ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
    throw new TypeError(field + " must be bounded plain text.");
  }
  return value.trim();
}

function parseTimestamp(value, field) {
  if (typeof value !== "string") {
    throw new TypeError(field + " must be an ISO-8601 timestamp with a timezone.");
  }
  const match = value.match(ISO_WITH_ZONE);
  if (!match) throw new TypeError(field + " must be an ISO-8601 timestamp with a timezone.");

  const [, year, month, day, hour, minute, second, fraction = "", zone] = match;
  const dateParts = [Number(year), Number(month), Number(day)];
  const timeParts = [Number(hour), Number(minute), Number(second)];
  const calendar = new Date(Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2]));
  if (calendar.getUTCFullYear() !== dateParts[0] ||
      calendar.getUTCMonth() + 1 !== dateParts[1] ||
      calendar.getUTCDate() !== dateParts[2] ||
      timeParts[0] > 23 || timeParts[1] > 59 || timeParts[2] > 59) {
    throw new TypeError(field + " contains an invalid calendar date or time.");
  }
  if (zone !== "Z") {
    const offsetHours = Number(zone.slice(1, 3));
    const offsetMinutes = Number(zone.slice(4, 6));
    if (offsetHours > 23 || offsetMinutes > 59) {
      throw new TypeError(field + " contains an invalid timezone offset.");
    }
  }
  // Preserve the fractional component in parsing, while canonicalizing to UTC.
  const normalizedFraction = fraction ? "." + fraction.padEnd(3, "0") : "";
  const normalized = year + "-" + month + "-" + day + "T" +
    hour + ":" + minute + ":" + second + normalizedFraction + (zone === "Z" ? "+00:00" : zone);
  const date = new Date(normalized);
  if (!Number.isFinite(date.getTime())) throw new TypeError(field + " must be a valid timestamp.");
  return date;
}

function canonicalHttpUrl(value) {
  if (typeof value !== "string" || value.length > 2048) {
    throw new TypeError("sourceUrl must be a bounded HTTP(S) URL.");
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError("sourceUrl must be a valid URL.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new TypeError("sourceUrl must use HTTP(S) and must not contain credentials.");
  }
  url.hash = "";
  return url.toString();
}

function normalizeClaim(claim, index) {
  if (!claim || typeof claim !== "object" || Array.isArray(claim)) {
    throw new TypeError("claims[" + index + "] must be an object.");
  }
  const allowed = new Set(["text", "anchor", "confidence", "subject", "predicate", "object", "polarity"]);
  if (Object.keys(claim).some((key) => !allowed.has(key))) {
    throw new TypeError("claims[" + index + "] contains unsupported fields.");
  }
  const result = { text: boundedText(claim.text, "claim.text", 1000) };
  if (claim.anchor !== undefined) result.anchor = boundedText(claim.anchor, "claim.anchor", 500);
  const structuredFields = ["subject", "predicate", "object"];
  const suppliedStructuredFields = structuredFields.filter((field) => claim[field] !== undefined);
  if (suppliedStructuredFields.length > 0 && suppliedStructuredFields.length !== structuredFields.length) {
    throw new TypeError("Structured claims require subject, predicate, and object together.");
  }
  for (const field of structuredFields) {
    if (claim[field] !== undefined) result[field] = boundedText(claim[field], "claim." + field, 500);
  }
  if (claim.polarity !== undefined) {
    if (!["positive", "negative"].includes(claim.polarity)) {
      throw new TypeError("claim.polarity must be positive or negative.");
    }
    result.polarity = claim.polarity;
  }
  if (claim.confidence !== undefined) {
    if (!Number.isFinite(claim.confidence) || claim.confidence < 0 || claim.confidence > 1) {
      throw new TypeError("claim.confidence must be between 0 and 1.");
    }
    result.confidence = claim.confidence;
  }
  return Object.freeze(result);
}

export function createEvidenceCapsule(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Evidence capsule input must be an object.");
  }
  const allowed = new Set([
    "sourceUrl", "retrievedAt", "contentSha256", "title", "claims",
    "privacy", "trust", "expiresAt", "ownerApproved"
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key))) {
    throw new TypeError("Evidence capsule contains unsupported fields.");
  }

  const sourceUrl = canonicalHttpUrl(input.sourceUrl);
  const retrievedAt = parseTimestamp(input.retrievedAt, "retrievedAt");
  if (typeof input.contentSha256 !== "string" || !SHA256.test(input.contentSha256)) {
    throw new TypeError("contentSha256 must be a SHA-256 hex digest.");
  }
  if (!Array.isArray(input.claims) || input.claims.length > MAX_CLAIMS) {
    throw new TypeError("claims must contain at most 30 items.");
  }
  if (!PRIVACY.has(input.privacy) || !TRUST.has(input.trust)) {
    throw new TypeError("privacy or trust classification is invalid.");
  }
  if (input.ownerApproved !== undefined && typeof input.ownerApproved !== "boolean") {
    throw new TypeError("ownerApproved must be boolean.");
  }

  const capsule = {
    schemaVersion: 1,
    sourceUrl,
    retrievedAt: retrievedAt.toISOString(),
    contentSha256: input.contentSha256.toLowerCase(),
    title: boundedText(input.title, "title", 300),
    claims: Object.freeze(input.claims.map(normalizeClaim)),
    privacy: input.privacy,
    trust: input.trust,
    ownerApproved: input.ownerApproved === true
  };

  if (input.expiresAt !== undefined) {
    const expiresAt = parseTimestamp(input.expiresAt, "expiresAt");
    if (expiresAt.getTime() <= retrievedAt.getTime()) {
      throw new TypeError("expiresAt must be later than retrievedAt.");
    }
    capsule.expiresAt = expiresAt.toISOString();
  }
  return Object.freeze(capsule);
}

export function getEvidenceFreshness(capsule, now = new Date()) {
  if (!capsule || typeof capsule !== "object") throw new TypeError("capsule is required.");
  const currentTime = now instanceof Date ? now : parseTimestamp(now, "now");
  if (!Number.isFinite(currentTime.getTime())) throw new TypeError("now must be a valid date.");
  if (capsule.expiresAt !== undefined) {
    const expiry = parseTimestamp(capsule.expiresAt, "capsule.expiresAt");
    if (expiry.getTime() <= currentTime.getTime()) return "stale";
  }
  return "fresh";
}

export function sha256Content(content) {
  if (!(typeof content === "string" || content instanceof Uint8Array)) {
    throw new TypeError("content must be text or bytes.");
  }
  return createHash("sha256").update(content).digest("hex");
}
