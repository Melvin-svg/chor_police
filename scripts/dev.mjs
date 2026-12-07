import { spawn } from "node:child_process";

const procs = [
  spawn("npm", ["run", "dev", "--workspace=@rrcs/server"], {
    stdio: "inherit",
    shell: false,
  }),
  spawn("npm", ["run", "dev", "--workspace=@rrcs/web"], {
    stdio: "inherit",
    shell: false,
  }),
];

function shutdown(signal) {
  for (const p of procs) {
    if (!p.killed) p.kill(signal);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

for (const p of procs) {
  p.on("exit", (code) => {
    if (code && code !== 0) {
      shutdown("SIGTERM");
      process.exit(code);
    }
  });
}
