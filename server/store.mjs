import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSeedState } from "./seed.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dataDirectory = path.resolve(process.env.MARGINLENS_DATA_DIR || path.join(root, ".data"));
const stateFile = path.join(dataDirectory, "state.json");
let cachedState;
let writeQueue = Promise.resolve();

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function normalizeState(value) {
  if (!isRecord(value)) throw new Error("Workspace state must be an object.");
  if (!Array.isArray(value.customers) || !Array.isArray(value.events) || !Array.isArray(value.recommendations)) {
    throw new Error("Workspace state is missing required collections.");
  }
  if (value.customers.length > 5000 || value.events.length > 250000 || value.recommendations.length > 10000) {
    throw new Error("Workspace data exceeds the demo storage limits.");
  }

  const customerIds = new Set();
  const customers = value.customers.map((item) => {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string") {
      throw new Error("Each customer needs an id and a name.");
    }
    if (!Number.isFinite(Number(item.mrrUsd)) || Number(item.mrrUsd) < 0) {
      throw new Error("Customer recurring revenue must be a non-negative number.");
    }
    customerIds.add(item.id);
    return {
      id: item.id.slice(0, 80),
      name: item.name.slice(0, 140),
      segment: String(item.segment || "Uncategorized").slice(0, 80),
      plan: String(item.plan || "Unassigned").slice(0, 80),
      mrrUsd: Number(item.mrrUsd),
      color: String(item.color || "#c7f36a").slice(0, 24),
    };
  });

  const events = value.events.map((item) => {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.customerId !== "string") {
      throw new Error("Each usage event needs an id and a customerId.");
    }
    const numericFields = ["requests", "inputTokens", "outputTokens", "costUsd"];
    for (const field of numericFields) {
      if (!Number.isFinite(Number(item[field])) || Number(item[field]) < 0) {
        throw new Error("Usage event " + field + " must be a non-negative number.");
      }
    }
    const recordedAt = new Date(item.recordedAt).toISOString();
    return {
      id: item.id.slice(0, 160),
      customerId: item.customerId.slice(0, 80),
      model: String(item.model || "unknown").slice(0, 100),
      feature: String(item.feature || "Unassigned").slice(0, 120),
      requests: Number(item.requests),
      inputTokens: Number(item.inputTokens),
      outputTokens: Number(item.outputTokens),
      costUsd: Number(item.costUsd),
      recordedAt,
    };
  });

  const recommendations = value.recommendations.map((item) => {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.title !== "string") {
      throw new Error("Each recommendation needs an id and a title.");
    }
    return {
      id: item.id.slice(0, 120),
      customerId: String(item.customerId || "").slice(0, 80),
      title: item.title.slice(0, 180),
      category: String(item.category || "Optimization").slice(0, 80),
      description: String(item.description || "").slice(0, 1200),
      monthlySavingsUsd: Math.max(0, Number(item.monthlySavingsUsd) || 0),
      confidence: Math.min(100, Math.max(0, Number(item.confidence) || 0)),
      status: ["ready", "review", "approved", "dismissed"].includes(item.status) ? item.status : "ready",
      evidence: Array.isArray(item.evidence) ? item.evidence.slice(0, 20).map((entry) => String(entry).slice(0, 400)) : [],
      createdAt: new Date(item.createdAt || Date.now()).toISOString(),
    };
  });

  const marginFloor = Number(value.settings?.marginFloor ?? 72);
  return {
    schemaVersion: 1,
    settings: {
      workspaceName: String(value.settings?.workspaceName || "MarginLens workspace").slice(0, 100),
      marginFloor: Math.min(99, Math.max(0, marginFloor)),
      currency: "USD",
      updatedAt: new Date().toISOString(),
    },
    customers,
    events: events.filter((event) => customerIds.has(event.customerId)),
    recommendations: recommendations.filter((item) => customerIds.has(item.customerId)),
  };
}

export async function loadState() {
  if (cachedState) return structuredClone(cachedState);
  try {
    const raw = await readFile(stateFile, "utf8");
    cachedState = normalizeState(JSON.parse(raw));
  } catch (error) {
    if (error?.code !== "ENOENT") console.warn("Starting with demo workspace data:", error.message);
    cachedState = createSeedState();
    await saveState(cachedState);
  }
  return structuredClone(cachedState);
}

export async function saveState(value) {
  const next = normalizeState(value);
  cachedState = next;
  writeQueue = writeQueue.then(async () => {
    await mkdir(dataDirectory, { recursive: true });
    const temporaryFile = stateFile + ".tmp";
    await writeFile(temporaryFile, JSON.stringify(next, null, 2), "utf8");
    await rename(temporaryFile, stateFile);
  });
  await writeQueue;
  return structuredClone(next);
}

export async function resetState() {
  return saveState(createSeedState());
}
