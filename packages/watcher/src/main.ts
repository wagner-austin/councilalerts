import { log } from "./entry/runtime.js";
import { runCollectorOnce, startCollectorDaemon } from "./collector.js";

async function main(): Promise<void> {
  const once = process.argv.includes("--once");
  if (once) {
    await runCollectorOnce(process.env);
    return;
  }
  const handle = await startCollectorDaemon(process.env);
  let stopping = false;
  const shutdown = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    log("info", `Received ${signal}, shutting down collector`);
    void handle.stop().finally(() => {
      process.exit(0);
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err: unknown) => {
  log("error", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
