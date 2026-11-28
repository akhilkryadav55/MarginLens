import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dataDirectory = path.resolve(process.env.MARGINLENS_DATA_DIR || path.join(root, ".data"));
const credentialFile = path.join(dataDirectory, "auth.json");
const scryptAsync = promisify(scrypt);
const sessions = new Map();
const sessionLifetimeMs = 12 * 60 * 60 * 1000;
let credentialCache;
let bootstrapTokenDigest;
let setupInProgress = false;

async function readCredential() {
  if (credentialCache !== undefined) return credentialCache;
  try {
    const parsed = JSON.parse(await readFile(credentialFile, "utf8"));
    if (
      parsed?.version !== 1 || parsed?.algorithm !== "scrypt" ||
      typeof parsed.salt !== "string" || typeof parsed.hash !== "string"
    ) throw new Error("Invalid admin credential record.");
    const salt = Buffer.from(parsed.salt, "base64url");
    const hash = Buffer.from(parsed.hash, "base64url");
    if (salt.length < 16 || hash.length !== 64) throw new Error("Invalid admin credential record.");
    credentialCache = { salt, hash };
    return credentialCache;
  } catch (error) {
    if (error?.code === "ENOENT") {
      credentialCache = null;
      return null;
    }
    throw new Error("Could not read the admin credential store.");
  }
}

async function writeCredential(record) {
  await mkdir(dataDirectory, { recursive: true, mode: 0o700 });
  const temporaryFile = credentialFile + ".tmp-" + randomBytes(6).toString("hex");
  const document = JSON.stringify({
    version: 1,
    algorithm: "scrypt",
    salt: record.salt.toString("base64url"),
    hash: record.hash.toString("base64url"),
  });
  await writeFile(temporaryFile, document, { encoding: "utf8", flag: "wx", mode: 0o600 });
  await rename(temporaryFile, credentialFile);
  credentialCache = record;
}

function digestToken(value) {
  return createHash("sha256").update(value, "utf8").digest();
}

async function derivePassword(password, salt) {
  return Buffer.from(await scryptAsync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }));
}

export async function initializeAuth() {
  if (await readCredential()) return;
  const configuredToken = process.env.MARGINLENS_SETUP_TOKEN;
  if (process.env.NODE_ENV === "production" && (!configuredToken || configuredToken.length < 32)) {
    throw new Error("Set MARGINLENS_SETUP_TOKEN to at least 32 characters before first production start.");
  }
  const token = configuredToken || randomBytes(32).toString("base64url");
  bootstrapTokenDigest = digestToken(token);
  if (configuredToken) {
    console.info("MarginLens first-run setup is enabled with MARGINLENS_SETUP_TOKEN.");
  } else {
    console.info("MarginLens first-run admin setup token: " + token);
    console.info("Enter this one-time token in the local setup screen, then store your password safely.");
  }
}

function sessionFor(rawToken) {
  if (typeof rawToken !== "string" || rawToken.length < 32 || rawToken.length > 128) return null;
  const key = digestToken(rawToken).toString("hex");
  const session = sessions.get(key);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(key);
    return null;
  }
  session.expiresAt = Date.now() + sessionLifetimeMs;
  return { key, session };
}

export async function authStatus(rawToken) {
  const credential = await readCredential();
  const found = sessionFor(rawToken);
  return {
    setupRequired: !credential,
    authenticated: Boolean(credential && found),
    csrfToken: found?.session.csrfToken,
  };
}

function newSession() {
  if (sessions.size >= 5000) sessions.delete(sessions.keys().next().value);
  const token = randomBytes(32).toString("base64url");
  const key = digestToken(token).toString("hex");
  const csrfToken = randomBytes(32).toString("base64url");
  sessions.set(key, { csrfToken, expiresAt: Date.now() + sessionLifetimeMs });
  const now = Date.now();
  for (const [sessionKey, value] of sessions) if (value.expiresAt <= now) sessions.delete(sessionKey);
  return { token, csrfToken };
}

export async function setUpAdmin(token, password) {
  if (setupInProgress) return null;
  setupInProgress = true;
  try {
    if (await readCredential()) return null;
    if (!bootstrapTokenDigest || typeof token !== "string" || token.length > 256) return null;
    const candidate = digestToken(token);
    if (!timingSafeEqual(candidate, bootstrapTokenDigest)) return null;
    if (typeof password !== "string" || Array.from(password).length < 14 || Array.from(password).length > 128) {
      throw new Error("Choose an admin password between 14 and 128 characters.");
    }
    const salt = randomBytes(16);
    const hash = await derivePassword(password, salt);
    await writeCredential({ salt, hash });
    bootstrapTokenDigest = undefined;
    sessions.clear();
    return newSession();
  } finally {
    setupInProgress = false;
  }
}

export async function logIn(password) {
  const credential = await readCredential();
  if (!credential || typeof password !== "string" || password.length > 512) return null;
  const candidate = await derivePassword(password, credential.salt);
  if (!timingSafeEqual(candidate, credential.hash)) return null;
  return newSession();
}

export function logOut(rawToken) {
  const found = sessionFor(rawToken);
  if (found) sessions.delete(found.key);
}

export function verifyCsrf(rawToken, csrfToken) {
  const found = sessionFor(rawToken);
  if (!found || typeof csrfToken !== "string" || csrfToken.length > 128) return false;
  const expected = Buffer.from(found.session.csrfToken);
  const candidate = Buffer.from(csrfToken);
  return expected.length === candidate.length && timingSafeEqual(candidate, expected);
}

export function cookieName() {
  return process.env.NODE_ENV === "production" ? "__Host-marginlens_session" : "marginlens_session";
}

export function sessionCookie(token, clear = false) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return cookieName() + "=" + (clear ? "" : token) + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + (clear ? "0" : String(sessionLifetimeMs / 1000)) + secure;
}
