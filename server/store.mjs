import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSeedState } from "./seed.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dataDirectory = path.resolve(process.env.MARGINLENS_DATA_DIR || path.join(root, ".data"));
const stateFile = path.join(dataDirectory, "state.json");
let cachedState;
let writeQueue = Promise.resolve();
let encryptionKeyPromise;

async function encryptionKey() {
  if (!encryptionKeyPromise) {
    encryptionKeyPromise = (async () => {
      const configured = process.env.MARGINLENS_ENCRYPTION_KEY;
      if (configured) {
        const key = Buffer.from(configured, "base64url");
        if (key.length !== 32) throw new Error("MARGINLENS_ENCRYPTION_KEY must decode to exactly 32 bytes.");
        return key;
      }
      if (process.env.NODE_ENV === "production") {
        throw new Error("MARGINLENS_ENCRYPTION_KEY is required in production.");
      }

      await mkdir(dataDirectory, { recursive: true, mode: 0o700 });
      const keyFile = path.join(dataDirectory, "encryption.key");
      try {
        const key = await readFile(keyFile);
        if (key.length !== 32) throw new Error("Local data encryption key is invalid.");
        return key;
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
      const generated = randomBytes(32);
      try {
        await writeFile(keyFile, generated, { flag: "wx", mode: 0o600 });
        return generated;
      } catch (error) {
        if (error?.code !== "EEXIST") throw error;
        const key = await readFile(keyFile);
        if (key.length !== 32) throw new Error("Local data encryption key is invalid.");
        return key;
      }
    })();
  }
  return encryptionKeyPromise;
}

async function encryptState(plainText) {
  const key = await encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  return ["MARGINLENS_ENC_V1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join("\n");
}

async function decryptState(envelope) {
  const [version, ivText, tagText, ciphertextText] = envelope.split("\n");
  if (version !== "MARGINLENS_ENC_V1" || !ivText || !tagText || !ciphertextText) {
    throw new Error("Workspace data has an unsupported encrypted format.");
  }
  const iv = Buffer.from(ivText, "base64url");
  const tag = Buffer.from(tagText, "base64url");
  const ciphertext = Buffer.from(ciphertextText, "base64url");
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Workspace data encryption metadata is invalid.");
  const decipher = createDecipheriv("aes-256-gcm", await encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cleanText(value, fallback, maximum) {
  const cleaned = String(value ?? fallback).replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, maximum);
  return cleaned || fallback;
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
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string" || !item.id.trim() || !item.name.trim()) {
      throw new Error("Each customer needs an id and a name.");
    }
    if (!Number.isFinite(Number(item.mrrUsd)) || Number(item.mrrUsd) < 0) {
      throw new Error("Customer recurring revenue must be a non-negative number.");
    }
    const id = cleanText(item.id, "", 80);
    if (customerIds.has(id)) throw new Error("Customer IDs must be unique.");
    customerIds.add(id);
    const requestedColor = String(item.color || "#c7f36a");
    return {
      id,
      name: cleanText(item.name, "Unknown customer", 140),
      segment: cleanText(item.segment, "Uncategorized", 80),
      plan: cleanText(item.plan, "Unassigned", 80),
      mrrUsd: Number(item.mrrUsd),
      color: /^#[\da-f]{6}$/i.test(requestedColor) ? requestedColor : "#c7f36a",
    };
  });

  const eventIds = new Set();
  const events = value.events.map((item) => {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.customerId !== "string" || !item.id.trim() || !item.customerId.trim()) {
      throw new Error("Each usage event needs an id and a customerId.");
    }
    const numericFields = ["requests", "inputTokens", "outputTokens", "costUsd"];
    for (const field of numericFields) {
      if (!Number.isFinite(Number(item[field])) || Number(item[field]) < 0) {
        throw new Error("Usage event " + field + " must be a non-negative number.");
      }
    }
    const id = cleanText(item.id, "", 160);
    if (eventIds.has(id)) throw new Error("Usage event IDs must be unique.");
    eventIds.add(id);
    const recordedAt = new Date(item.recordedAt).toISOString();
    return {
      id,
      customerId: cleanText(item.customerId, "", 80),
      model: cleanText(item.model, "unknown", 100),
      feature: cleanText(item.feature, "Unassigned", 120),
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
    const savings = Number(item.monthlySavingsUsd);
    const confidence = Number(item.confidence);
    return {
      id: cleanText(item.id, "", 120),
      customerId: cleanText(item.customerId, "", 80),
      title: cleanText(item.title, "Untitled recommendation", 180),
      category: cleanText(item.category, "Optimization", 80),
      description: cleanText(item.description, "", 1200),
      monthlySavingsUsd: Number.isFinite(savings) ? Math.max(0, savings) : 0,
      confidence: Number.isFinite(confidence) ? Math.min(100, Math.max(0, confidence)) : 0,
      status: ["ready", "review", "approved", "dismissed"].includes(item.status) ? item.status : "ready",
      evidence: Array.isArray(item.evidence) ? item.evidence.slice(0, 20).map((entry) => cleanText(entry, "", 400)) : [],
      createdAt: new Date(item.createdAt || Date.now()).toISOString(),
    };
  });

  const requestedMarginFloor = Number(value.settings?.marginFloor ?? 72);
  const marginFloor = Number.isFinite(requestedMarginFloor) ? requestedMarginFloor : 72;
  return {
    schemaVersion: 1,
    settings: {
      workspaceName: cleanText(value.settings?.workspaceName, "MarginLens workspace", 100),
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
    const encrypted = raw.startsWith("MARGINLENS_ENC_V1\n");
    const serialized = encrypted ? await decryptState(raw) : raw;
    cachedState = normalizeState(JSON.parse(serialized));
    if (!encrypted) await saveState(cachedState);
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error("Could not load local workspace data:", error.message);
      throw new Error("Workspace data could not be read or authenticated. The existing file was left unchanged.");
    }
    cachedState = createSeedState();
    await saveState(cachedState);
  }
  return structuredClone(cachedState);
}

export async function saveState(value) {
  const next = normalizeState(value);
  writeQueue = writeQueue.catch(() => {}).then(async () => {
    await mkdir(dataDirectory, { recursive: true, mode: 0o700 });
    const temporaryFile = stateFile + ".tmp";
    const envelope = await encryptState(JSON.stringify(next));
    await writeFile(temporaryFile, envelope, { encoding: "utf8", mode: 0o600 });
    await rename(temporaryFile, stateFile);
  });
  await writeQueue;
  cachedState = next;
  return structuredClone(next);
}

export async function resetState() {
  return saveState(createSeedState());
}
