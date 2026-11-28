import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const commands = [
  { name: "api", args: ["--watch", "server/index.mjs"] },
  { name: "web", args: ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1"] },
];

const children = commands.map(({ name, args }) => {
  const child = spawn(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, FORCE_COLOR: "1" },
  });
  child.on("exit", (code) => {
    if (code && code !== 0) {
      console.error(name + " process exited with code " + code);
      stopAll();
      process.exitCode = code;
    }
  });
  return child;
});

function stopAll() {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
}

process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);
