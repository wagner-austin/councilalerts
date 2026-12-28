export const PUBLISHED_HOSTS_ENV = "MCP_PUBLISHED_HOSTS";

const BARE_HOST = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/;

export interface McpServerConfig {
  readonly name: string;
  readonly port: number;
  readonly host: string;
  readonly apiKey: string | null;
  readonly transport: "stdio" | "http";

  readonly publishedHosts: readonly string[];
}

export function parsePublishedHosts(raw: string | undefined): readonly string[] {
  if (raw === undefined) return [];
  return raw.split(",").map((entry) => {
    const host = entry.trim();
    if (!BARE_HOST.test(host)) {
      throw new Error(
        `${PUBLISHED_HOSTS_ENV}='${raw}': entry '${host}' is not a bare hostname or address`,
      );
    }
    return host;
  });
}

export function readConfig(
  name: string,
  defaults: { readonly port: number; readonly host: string },
  env: Readonly<Record<string, string | undefined>>,
  argv: readonly string[],
): McpServerConfig {
  const prefix = name.toUpperCase().replace(/-/g, "_");
  const portEnv = env[`${prefix}_PORT`];
  const hostEnv = env[`${prefix}_HOST`];
  const apiKeyEnv = env[`${prefix}_API_KEY`];
  const transportEnv = env[`${prefix}_TRANSPORT`];

  return {
    name,
    port: portEnv !== undefined ? Number(portEnv) : defaults.port,
    host: hostEnv ?? defaults.host,
    apiKey: apiKeyEnv !== undefined && apiKeyEnv !== "" ? apiKeyEnv : null,
    transport:
      transportEnv === "stdio" || argv.includes("--stdio") ? "stdio" : "http",
    publishedHosts: parsePublishedHosts(env[PUBLISHED_HOSTS_ENV]),
  };
}

export function requireEnv(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
  reason: string,
): string {
  const value = env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(`Required env var ${name} is not set. ${reason}`);
  }
  return value;
}
