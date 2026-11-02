const encoder = new TextEncoder();

export async function constantTimeSecretMatches(supplied, expected) {
  if (typeof supplied !== "string" || typeof expected !== "string" || !supplied || !expected) return false;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto is required for secret comparison.");
  const [left, right] = await Promise.all([
    subtle.digest("SHA-256", encoder.encode(supplied)),
    subtle.digest("SHA-256", encoder.encode(expected))
  ]);
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

export function createRateLimiter({
  windowMs = 60_000,
  maxRequests = 120,
  maxEntries = 2_048,
  now = () => Date.now()
} = {}) {
  if (!Number.isInteger(windowMs) || windowMs < 1 ||
      !Number.isInteger(maxRequests) || maxRequests < 1 ||
      !Number.isInteger(maxEntries) || maxEntries < 1 ||
      typeof now !== "function") {
    throw new TypeError("Invalid rate limiter configuration.");
  }

  const entries = new Map();

  return {
    check(key) {
      if (typeof key !== "string" || !key) return { allowed: false, retryAfterSeconds: 1 };
      const timestamp = now();
      let entry = entries.get(key);

      if (!entry || timestamp - entry.startedAt >= windowMs || timestamp < entry.startedAt) {
        if (!entry && entries.size >= maxEntries) {
          for (const [storedKey, stored] of entries) {
            if (timestamp - stored.startedAt >= windowMs || timestamp < stored.startedAt) entries.delete(storedKey);
          }
        }
        if (!entry && entries.size >= maxEntries) return { allowed: false, retryAfterSeconds: 1 };
        entry = { startedAt: timestamp, count: 0 };
        entries.set(key, entry);
      }

      if (entry.count >= maxRequests) {
        const remaining = Math.max(1, Math.ceil((entry.startedAt + windowMs - timestamp) / 1000));
        return { allowed: false, retryAfterSeconds: remaining };
      }

      entry.count += 1;
      return { allowed: true, retryAfterSeconds: 0 };
    }
  };
}
