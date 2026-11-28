import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { securityHeaders } from "./server/security.mjs";

const headers = securityHeaders();
delete headers["Strict-Transport-Security"];
headers["Content-Security-Policy"] = (headers["Content-Security-Policy"] || "").replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:* ws://localhost:* wss://127.0.0.1:* wss://localhost:*");

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    headers,
    proxy: {
      "/api": "http://127.0.0.1:5179",
    },
  },
  preview: {
    host: "127.0.0.1",
    headers,
    proxy: {
      "/api": "http://127.0.0.1:5179",
    },
  },
  build: {
    target: "es2022",
    sourcemap: false,
  },
});
