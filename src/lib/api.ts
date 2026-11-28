import type { AppState } from "../types";

export interface AuthSession {
  authenticated: boolean;
  setupRequired: boolean;
  csrfToken?: string;
}

let csrfToken = "";

export function setCsrfToken(token: string | undefined): void {
  csrfToken = token || "";
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (["POST", "PUT", "PATCH", "DELETE"].includes((init?.method || "GET").toUpperCase()) && csrfToken) {
    headers.set("X-CSRF-Token", csrfToken);
  }
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers,
  });
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401 && !url.endsWith("/auth/login")) {
    window.dispatchEvent(new Event("marginlens-session-expired"));
  }
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : "The MarginLens API could not complete this request.");
  }
  return payload as T;
}

export const api = {
  authSession: () => request<AuthSession>("/api/auth/session"),
  setUpAdmin: (token: string, password: string) =>
    request<AuthSession>("/api/auth/setup", { method: "POST", body: JSON.stringify({ token, password }) }),
  logIn: (password: string) => request<AuthSession>("/api/auth/login", { method: "POST", body: JSON.stringify({ password }) }),
  logOut: () => request<{ authenticated: boolean }>("/api/auth/logout", { method: "POST", body: "{}" }),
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
