import { createReadStream } from "node:fs";
import { access, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { authStatus, cookieName, initializeAuth, logIn, logOut, sessionCookie, setUpAdmin, verifyCsrf } from "./auth.mjs";
import { importRows } from "./import.mjs";
import { normalizeState, loadState, resetState, saveState } from "./store.mjs";
import { assertProductionConfig, clientAddress, consumeRateLimit, HttpError, newRequestId, readJson, requireSameOrigin, securityHeaders } from "./security.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, "dist");
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function sendJson(response, status, value, extraHeaders = {}) {
  response.writeHead(status, {
    ...securityHeaders(),
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  response.end(JSON.stringify(value));
}

function limitFor(request, pathname) {
  if (pathname === "/api/auth/setup") return [4, 15 * 60 * 1000];
  if (pathname === "/api/auth/login") return [8, 15 * 60 * 1000];
  if (pathname.startsWith("/api/auth/")) return [120, 60 * 1000];
  if (pathname === "/api/import") return [30, 60 * 1000];
  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method || "")) return [60, 60 * 1000];
  return [180, 60 * 1000];
}

function parseCookies(request) {
  const source = request.headers.cookie || "";
  if (source.length > 4096) return new Map();
  return new Map(source.split(";").map((part) => {
    const separator = part.indexOf("=");
    return separator < 0 ? ["", ""] : [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }));
}

function getSessionToken(request) {
  return parseCookies(request).get(cookieName()) || "";
}

async function serveFile(request, response, pathname) {
  let decodedPath;
  try { decodedPath = decodeURIComponent(pathname); }
  catch { throw new HttpError(400, "Invalid path."); }
  if (decodedPath.includes("\\") || decodedPath.includes("\0")) throw new HttpError(400, "Invalid path.");
  const target = path.resolve(dist, "." + decodedPath);
  const relative = path.relative(dist, target);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
    throw new HttpError(400, "Invalid path.");
  }
  let file = target;
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
    await access(file);
  } catch {
    file = path.join(dist, "index.html");
    try {
      await access(file);
    } catch {
      throw new HttpError(404, "Build the frontend with npm run build before using npm start.");
    }
  }

  response.writeHead(200, {
    ...securityHeaders(),
    "Cache-Control": file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable",
    "Content-Type": mimeTypes[path.extname(file)] || "application/octet-stream",
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  const stream = createReadStream(file);
  stream.on("error", () => {
    if (!response.headersSent) sendJson(response, 500, { error: "The requested file could not be served." });
    else response.destroy();
  });
  stream.pipe(response);
}

function audit(event, request) {
  console.info(JSON.stringify({ event, address: clientAddress(request), time: new Date().toISOString() }));
}

async function handleApi(request, response, url, requestId) {
  const pathname = url.pathname;
  const [limit, windowMs] = limitFor(request, pathname);
  const retryAfter = consumeRateLimit(clientAddress(request) + "|" + pathname, limit, windowMs);
  if (retryAfter) {
    sendJson(response, 429, { error: "Too many requests. Wait before trying again.", requestId }, { "Retry-After": String(retryAfter) });
    return;
  }

  if (request.method === "GET" && pathname === "/api/health") {
    sendJson(response, 200, { ok: true, service: "marginlens-api", schemaVersion: 1, requestId });
    return;
  }
  if (request.method === "GET" && pathname === "/api/auth/session") {
    sendJson(response, 200, await authStatus(getSessionToken(request)));
    return;
  }

  if (request.method === "POST" && pathname === "/api/auth/setup") {
    requireSameOrigin(request);
    const body = await readJson(request, 16 * 1024);
    let session;
    try {
      session = await setUpAdmin(body?.token, body?.password);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "Could not set up the admin account.");
    }
    if (!session) throw new HttpError(403, "The setup token is invalid or setup has already completed.");
    audit("admin_setup", request);
    sendJson(response, 201, { authenticated: true, setupRequired: false, csrfToken: session.csrfToken }, { "Set-Cookie": sessionCookie(session.token) });
    return;
  }

  if (request.method === "POST" && pathname === "/api/auth/login") {
    requireSameOrigin(request);
    const body = await readJson(request, 16 * 1024);
    const session = await logIn(body?.password);
    if (!session) throw new HttpError(401, "Sign-in failed. Check your password and try again.");
    audit("admin_login", request);
    sendJson(response, 200, { authenticated: true, setupRequired: false, csrfToken: session.csrfToken }, { "Set-Cookie": sessionCookie(session.token) });
    return;
  }

  const sessionToken = getSessionToken(request);
  const currentSession = await authStatus(sessionToken);
  if (!currentSession.authenticated) throw new HttpError(401, "Sign in to continue.");

  if (request.method === "POST" && pathname === "/api/auth/logout") {
    requireSameOrigin(request);
    if (!verifyCsrf(sessionToken, request.headers["x-csrf-token"])) throw new HttpError(403, "This request could not be verified.");
    logOut(sessionToken);
    audit("admin_logout", request);
    sendJson(response, 200, { authenticated: false }, { "Set-Cookie": sessionCookie("", true) });
    return;
  }

  const mutating = ["POST", "PUT", "PATCH", "DELETE"].includes(request.method || "");
  if (mutating) {
    requireSameOrigin(request);
    if (!verifyCsrf(sessionToken, request.headers["x-csrf-token"])) throw new HttpError(403, "This request could not be verified.");
  }

  if (request.method === "GET" && pathname === "/api/state") {
    sendJson(response, 200, await loadState());
    return;
  }
  if (request.method === "PUT" && pathname === "/api/state") {
    const body = await readJson(request);
    let valid;
    try { valid = normalizeState(body); }
    catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Workspace state is invalid."); }
    const state = await saveState(valid);
    audit("workspace_updated", request);
    sendJson(response, 200, state);
    return;
  }
  if (request.method === "POST" && pathname === "/api/reset") {
    const state = await resetState();
    audit("demo_workspace_reset", request);
    sendJson(response, 200, state);
    return;
  }
  if (request.method === "POST" && pathname === "/api/import") {
    const body = await readJson(request);
    let result;
    try { result = importRows(await loadState(), body?.rows); }
    catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "The import rows are invalid."); }
    const state = await saveState(result.state);
    audit("usage_imported_" + result.imported, request);
    sendJson(response, 200, { imported: result.imported, state });
    return;
  }
  throw new HttpError(404, "API endpoint not found.");
}

assertProductionConfig();
await initializeAuth();

const server = createServer(async (request, response) => {
  const requestId = newRequestId();
  try {
    const url = new URL(request.url || "/", "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url, requestId);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") throw new HttpError(405, "Method not allowed.");
    await serveFile(request, response, url.pathname === "/" ? "/index.html" : url.pathname);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status >= 500) console.error(JSON.stringify({ event: "request_failed", requestId, message: error instanceof Error ? error.message : "Unexpected server error." }));
    const message = status >= 500 ? "MarginLens could not complete this request." : error instanceof Error ? error.message : "Request could not be completed.";
    if (!response.headersSent) sendJson(response, status, { error: message, requestId });
    else response.destroy();
  }
});

server.requestTimeout = 15_000;
server.headersTimeout = 20_000;
server.keepAliveTimeout = 5_000;
server.maxRequestsPerSocket = 100;
server.on("clientError", (_error, socket) => {
  if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
});

const port = Number(process.env.PORT || 5179);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer from 1 to 65535.");
const host = process.env.HOST || "127.0.0.1";
server.listen(port, host, () => {
  console.info("MarginLens API listening at http://" + host + ":" + port);
});

function close() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on("SIGINT", close);
process.on("SIGTERM", close);
