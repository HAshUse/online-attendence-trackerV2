const activeStores = new Set();

const defaultKeyGenerator = (req) => {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
};

const pruneStore = (store, cutoff) => {
  for (const [key, timestamps] of store.entries()) {
    const recent = timestamps.filter((ts) => ts > cutoff);
    if (recent.length === 0) {
      store.delete(key);
    } else if (recent.length !== timestamps.length) {
      store.set(key, recent);
    }
  }
};

export const createRateLimiter = ({
  windowMs = 60 * 1000,
  max = 30,
  message = "Too many requests. Please try again later.",
  keyGenerator = defaultKeyGenerator,
} = {}) => {
  const hits = new Map();
  activeStores.add(hits);

  return (req, res, next) => {
    if (
      process.env.NODE_ENV === "test" &&
      req.headers?.["x-test-rate-limit"] !== "1"
    ) {
      return next();
    }

    const now = Date.now();
    const cutoff = now - windowMs;

    if (hits.size > 1000) {
      pruneStore(hits, cutoff);
    }

    const key = String(keyGenerator(req) || "unknown");
    const timestamps = (hits.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= max) {
      const oldest = timestamps[0] || now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + windowMs - now) / 1000)
      );
      res.set("Retry-After", String(retryAfterSeconds));
      hits.set(key, timestamps);
      return res.status(429).json({ message });
    }

    timestamps.push(now);
    hits.set(key, timestamps);
    return next();
  };
};

export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many authentication attempts. Please try again later.",
});

export const publicAttendanceLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: "Too many attendance requests. Please try again shortly.",
});

export const resetRateLimiters = () => {
  for (const store of activeStores) {
    store.clear();
  }
};
