import { randomBytes } from "node:crypto";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const rateBuckets = new Map();

export function assertProductionConfig() {
  if (process.env.NODE_ENV !== "production") return;
  const publicUrl = process.env.MARGINLENS_PUBLIC_URL;
  if (!publicUrl) throw new Error("Set MARGINLENS_PUBLIC_URL to the verified HTTPS custom domain before production start.");
  let parsed;
  try { parsed = new URL(publicUrl); } catch { throw new Error("MARGINLENS_PUBLIC_URL must be a valid HTTPS origin."); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error("MARGINLENS_PUBLIC_URL must be an HTTPS origin such as https://app.example.com.");
  }
  const keyText = process.env.MARGINLENS_ENCRYPTION_KEY || "";
  const key = Buffer.from(keyText, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== keyText.replace(/=+$/, "")) {
    throw new Error("Set MARGINLENS_ENCRYPTION_KEY to a base64url-encoded 32-byte key before production start.");
  }
  if (process.execArgv.some((argument) => argument.startsWith("--inspect")) || /(?:^|\s)--inspect(?:\s|=|$)/.test(process.env.NODE_OPTIONS || "")) {
    throw new Error("The Node.js inspector must be disabled in production.");
  }
}

export function securityHeaders() {
  const headers = {
    "Content-Security-Policy": "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Origin-Agent-Cluster": "?1",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-Permitted-Cross-Domain-Policies": "none",
    "X-XSS-Protection": "0",
  };
  if (process.env.NODE_ENV === "production" && process.env.MARGINLENS_PUBLIC_URL?.startsWith("https://")) {
    headers["Strict-Transport-Security"] = "max-age=31536000";
  }
  return headers;
}

export function clientAddress(request) {
  if (process.env.MARGINLENS_TRUST_PROXY === "1") {
    const forwarded = request.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length <= 512) {
      const address = forwarded.split(",")[0]?.trim();
      if (address && address.length <= 64) return address;
    }
  }
  return request.socket.remoteAddress || "unknown";
}

export function consumeRateLimit(key, limit, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  if (rateBuckets.size > 10000) {
    for (const [bucketKey, entry] of rateBuckets) if (entry.resetAt <= now) rateBuckets.delete(bucketKey);
    while (rateBuckets.size > 10000) rateBuckets.delete(rateBuckets.keys().next().value);
  }
  return bucket.count <= limit ? 0 : Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
}

export function isSameOrigin(request) {
  const originHeader = request.headers.origin;
  if (typeof originHeader !== "string" || originHeader.length > 512) return false;
  try {
    const origin = new URL(originHeader);
    if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) return false;
    if (process.env.NODE_ENV === "production") {
      return origin.origin === new URL(process.env.MARGINLENS_PUBLIC_URL).origin;
    }
    const host = request.headers.host;
    return Boolean(host && origin.host.toLowerCase() === host.toLowerCase() && ["http:", "https:"].includes(origin.protocol));
  } catch {
    return false;
  }
}

export function requireSameOrigin(request) {
  if (!isSameOrigin(request)) throw new HttpError(403, "This request did not come from the MarginLens origin.");
}

export async function readJson(request, limit = 5 * 1024 * 1024) {
  const contentType = String(request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new HttpError(415, "Send this request as application/json.");
  const declaredSize = Number(request.headers["content-length"] || 0);
  if (declaredSize > limit) throw new HttpError(413, "Request payload exceeds the 5 MB limit.");
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "Request payload exceeds the 5 MB limit.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

export function newRequestId() {
  return randomBytes(8).toString("hex");
}
