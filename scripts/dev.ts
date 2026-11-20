export {};
// Runs API server (watch mode) and Vite dev server together.
const env = { ...process.env, OZTURK_DATA: "./data" };
const procs = [
  Bun.spawn(["bun", "--watch", "server/index.ts"], { env, stdout: "inherit", stderr: "inherit" }),
  Bun.spawn(["bunx", "vite"], { env, stdout: "inherit", stderr: "inherit" }),
];
const stop = () => procs.forEach((p) => p.kill());
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
await Promise.race(procs.map((p) => p.exited));
stop();
