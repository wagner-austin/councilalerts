import type { QueryResult } from "./_test_hooks.js";

export interface QueryProbe {

  readonly name: string;

  readonly sql: string;
}

interface ProbeQueryExecutor {
  query(text: string): Promise<QueryResult>;
}

export async function assertQueryProbes(
  probes: readonly QueryProbe[],
  executor: ProbeQueryExecutor,
): Promise<void> {
  for (const probe of probes) {
    let result: QueryResult;
    try {
      result = await executor.query(probe.sql);
    } catch (error: unknown) {
      throw new Error(
        `Query probe '${probe.name}' failed: the database cannot run ${probe.sql}`,
        { cause: error },
      );
    }
    if (result.rowCount === 0) {
      throw new Error(`Query probe '${probe.name}' answered no row for ${probe.sql}`);
    }
  }
}

interface TriggerProbeSpec {
  readonly trigger: string;
  readonly table: string;
  readonly label: string;
}

export function triggerPresenceProbe(spec: TriggerProbeSpec): QueryProbe {
  return Object.freeze({
    name: `${spec.trigger} on ${spec.table} (${spec.label})`,
    sql: `SELECT 1 FROM pg_trigger WHERE tgname = '${spec.trigger}' AND tgrelid = '${spec.table}'::regclass`,
  });
}

export function triggerPresenceProbes(
  specs: readonly TriggerProbeSpec[],
): readonly QueryProbe[] {
  return specs.map(triggerPresenceProbe);
}
