import type { AppState } from "../types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : "The MarginLens API could not complete this request.");
  }
  return payload as T;
}

export const api = {
  load: () => request<AppState>("/api/state"),
  save: (state: AppState) => request<AppState>("/api/state", { method: "PUT", body: JSON.stringify(state) }),
  reset: () => request<AppState>("/api/reset", { method: "POST" }),
  importRows: (rows: Array<Record<string, unknown>>) =>
    request<{ imported: number; state: AppState }>("/api/import", {
      method: "POST",
      body: JSON.stringify({ rows }),
    }),
  health: () => request<{ ok: boolean; service: string }>("/api/health"),
};
