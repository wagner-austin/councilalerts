import { requireNumber } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

import { _requireFirstRow } from "./_row-mapping.js";

export enum AgendaStatus {
  Parsed = "parsed",
  Empty = "empty",
  Scheduled = "scheduled",
}

type TerminalAgendaStatus = AgendaStatus.Parsed | AgendaStatus.Empty;

interface UpdateAgendaStatusParams {

  readonly tenantId: string;
  readonly meetingId: number;
  readonly agendaStatus: TerminalAgendaStatus;
}

export async function updateAgendaStatus(
  client: DbClient,
  params: UpdateAgendaStatusParams,
): Promise<number> {
  const result = await client.query(
    `UPDATE mtg_meetings
        SET agenda_status = $3::text
      WHERE id = $1::int
        AND EXISTS (
          SELECT 1 FROM mtg_bodies
           WHERE id = mtg_meetings.body_id
             AND tenant_id = $2::uuid
        )
      RETURNING id`,
    [params.meetingId, params.tenantId, params.agendaStatus],
  );
  const row = _requireFirstRow(
    result.rows[0],
    `updateAgendaStatus(tenant=${params.tenantId.slice(0, 8)}…, meetingId=${String(params.meetingId)}, status=${params.agendaStatus})`,
  );
  return requireNumber(row["id"], "mtg_meetings.id");
}
