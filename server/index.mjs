import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { access, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importRows } from "./import.mjs";
import { loadState, resetState, saveState } from "./store.mjs";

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

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

async function readJson(request, limit = 5 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error("Request payload exceeds the 5 MB demo limit.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Request body must be valid JSON.");
  }
}

async function serveFile(request, response, pathname) {
  const decodedPath = decodeURIComponent(pathname);
  const target = path.resolve(dist, "." + decodedPath);
  if (!target.startsWith(dist + path.sep) && target !== path.join(dist, "index.html")) {
    sendJson(response, 400, { error: "Invalid path." });
    return;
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
      sendJson(response, 404, { error: "Build the frontend with npm run build before using npm start." });
      return;
    }
  }

  response.writeHead(200, {
    "Content-Type": mimeTypes[path.extname(file)] || "application/octet-stream",
    "Cache-Control": file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  createReadStream(file).pipe(response);
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      if (request.method === "GET" && url.pathname === "/api/health") {
        sendJson(response, 200, { ok: true, service: "marginlens-api", schemaVersion: 1 });
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/state") {
        sendJson(response, 200, await loadState());
        return;
      }
      if (request.method === "PUT" && url.pathname === "/api/state") {
        const body = await readJson(request);
        sendJson(response, 200, await saveState(body));
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/reset") {
        sendJson(response, 200, await resetState());
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/import") {
        const body = await readJson(request);
        const result = importRows(await loadState(), body.rows);
        const state = await saveState(result.state);
        sendJson(response, 200, { imported: result.imported, state });
        return;
      }
      sendJson(response, 404, { error: "API endpoint not found." });
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    await serveFile(request, response, url.pathname === "/" ? "/index.html" : url.pathname);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    sendJson(response, 400, { error: message });
  }
});

const port = Number(process.env.PORT || 5179);
const host = process.env.HOST || "127.0.0.1";
server.listen(port, host, () => {
  console.log("MarginLens API listening at http://" + host + ":" + port);
});

function close() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on("SIGINT", close);
process.on("SIGTERM", close);
