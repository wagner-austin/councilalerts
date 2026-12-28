import * as net from "net";

export async function closedPort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const addr = probe.address();
  if (addr === null || typeof addr === "string") throw new Error("probe has no port");
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return addr.port;
}
