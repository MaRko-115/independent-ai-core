function normalize(value) {
  return value.normalize("NFKC")
    .toLocaleLowerCase("und")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u200E\u200F\u202A-\u202E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalSource(sourceUrl) {
  let url;
  try {
    url = new URL(sourceUrl);
  } catch {
    throw new TypeError("sourceUrl must be a valid URL.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new TypeError("sourceUrl must use HTTP(S) without credentials.");
  }
  url.hash = "";
  return url.toString();
}

function structuredKey(claim) {
  if (!claim || typeof claim !== "object" ||
      typeof claim.subject !== "string" ||
      typeof claim.predicate !== "string" ||
      typeof claim.object !== "string") {
    return null;
  }
  return normalize(claim.subject) + "\u001f" + normalize(claim.predicate);
}

function valueKey(claim) {
  const polarity = claim.polarity ?? "positive";
  return normalize(claim.object) + "\u001f" + polarity;
}

/**
 * Compare structured claims across evidence capsules.
 * This reports agreement/disagreement, not truth or source credibility.
 * Capsules with the same canonical source URL count as one source.
 */
export function compareEvidenceClaims(capsules) {
  if (!Array.isArray(capsules)) throw new TypeError("capsules must be an array.");
  if (capsules.length > 500) throw new TypeError("capsules must contain at most 500 items.");

  const groups = new Map();
  for (const capsule of capsules) {
    if (!capsule || typeof capsule !== "object" ||
        typeof capsule.sourceUrl !== "string" || !Array.isArray(capsule.claims)) {
      throw new TypeError("Each capsule must include sourceUrl and claims.");
    }
    for (const claim of capsule.claims) {
      const key = structuredKey(claim);
      if (!key) continue;
      let group = groups.get(key);
      if (!group) {
        group = {
          subject: claim.subject.trim(),
          predicate: claim.predicate.trim(),
          values: new Map()
        };
        groups.set(key, group);
      }
      const valKey = valueKey(claim);
      let value = group.values.get(valKey);
      if (!value) {
        value = {
          object: claim.object.trim(),
          polarity: claim.polarity ?? "positive",
          sources: new Set(),
          evidence: []
        };
        group.values.set(valKey, value);
      }
      const sourceUrl = canonicalSource(capsule.sourceUrl);\n      value.sources.add(sourceUrl);
      value.evidence.push({
        sourceUrl: canonicalSource(capsule.sourceUrl),
        title: typeof capsule.title === "string" ? capsule.title : "",
        retrievedAt: typeof capsule.retrievedAt === "string" ? capsule.retrievedAt : "",
        trust: typeof capsule.trust === "string" ? capsule.trust : "unverified",
        ownerApproved: capsule.ownerApproved === true,
        claimText: typeof claim.text === "string" ? claim.text : ""
      });
    }
  }

  return [...groups.values()].map((group) => {
    const values = [...group.values.values()].map((value) => ({
      object: value.object,
      polarity: value.polarity,
      sourceCount: value.sources.size,
      sources: [...value.sources].sort(),
      evidence: value.evidence
    }));
    const status = values.length > 1
      ? "conflicting"
      : values[0].sourceCount > 1
        ? "corroborated"
        : "single-source";
    return Object.freeze({
      subject: group.subject,
      predicate: group.predicate,
      status,
      values: Object.freeze(values.map((value) => Object.freeze({
        ...value,
        sources: Object.freeze(value.sources),
        evidence: Object.freeze(value.evidence.map((item) => Object.freeze(item)))
      })))
    });
  }).sort((a, b) =>
    normalize(a.subject).localeCompare(normalize(b.subject), "und") ||
    normalize(a.predicate).localeCompare(normalize(b.predicate), "und")
  );
}
