import {
  PLATFORM_KEY_PARSE_REVISIONS,
  decodePlatformKey,
  knownPlatformKeyMember,
  requireBoolean,
  requireNumber,
  requireString,
} from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";

interface GetKnownPlatformKeysForBodyParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly sinceDays: number;
}

export async function getKnownPlatformKeysForBody(
  client: DbClient,
  params: GetKnownPlatformKeysForBodyParams,
): Promise<ReadonlySet<string>> {
  const revisions = Object.entries(PLATFORM_KEY_PARSE_REVISIONS);
  const result = await client.query(
    `SELECT k.key_type, k.key_value
       FROM mtg_platform_keys k
       JOIN mtg_meetings m ON m.id = k.meeting_id
       JOIN mtg_bodies   b ON b.id = m.body_id
       JOIN unnest($5::text[], $6::int[]) AS r(key_type, revision)
         ON r.key_type = k.key_type
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.date < (now() - ($4::int || ' days')::interval)::date
        AND k.parse_revision >= r.revision
        AND (
          (
            m.agenda_status = 'parsed'
            AND EXISTS (
              SELECT 1 FROM mtg_agenda_items ai WHERE ai.meeting_id = m.id
            )
          )
          OR m.agenda_status = 'empty'
        )`,
    [
      params.tenantId,
      params.jurisdiction,
      params.bodySlug,
      params.sinceDays,
      revisions.map(([keyType]) => keyType),
      revisions.map(([, revision]) => revision),
    ],
  );
  const keys = new Set<string>();
  for (const row of result.rows) {

    const key = decodePlatformKey(row, "mtg_platform_keys row");
    keys.add(knownPlatformKeyMember(key.keyType, key.keyValue));
  }
  return Object.freeze(keys);
}

export interface ResolvedTargetedMeeting {
  readonly meetingId: number;
  readonly date: string;
  readonly isPrimary: boolean;

  readonly storedKeys: readonly string[];
}

export interface ResolveTargetedMeetingsResult {
  readonly meetings: readonly ResolvedTargetedMeeting[];

  readonly allStoredKeys: ReadonlySet<string>;

  readonly missingKeys: readonly string[];
}

interface ResolveTargetedMeetingsParams {
  readonly tenantId: string;
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly platformKeys: readonly string[];
}

export async function resolveTargetedMeetingsByPlatformKeys(
  client: DbClient,
  params: ResolveTargetedMeetingsParams,
): Promise<ResolveTargetedMeetingsResult> {
  const keyTypes: string[] = [];
  const keyValues: string[] = [];
  for (const member of params.platformKeys) {
    const sep = member.indexOf(":");
    keyTypes.push(member.slice(0, sep));
    keyValues.push(member.slice(sep + 1));
  }
  const result = await client.query(
    `WITH req(key_type, key_value) AS (
       SELECT * FROM unnest($4::text[], $5::text[])
     ),
     matched AS (
       SELECT DISTINCT r.key_type AS req_key_type,
              r.key_value AS req_key_value,
              m.id AS meeting_id,
              m.date::text AS date,
              m.is_primary
         FROM req r
         JOIN mtg_bodies b
           ON b.tenant_id = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug = $3::text
         JOIN mtg_platform_keys k
           ON k.body_id = b.id
          AND k.key_type = r.key_type
          AND k.key_value = r.key_value
         JOIN mtg_meetings m
           ON m.id = k.meeting_id
          AND m.body_id = b.id
     )
     SELECT mat.req_key_type,
            mat.req_key_value,
            mat.meeting_id,
            mat.date,
            mat.is_primary,
            allk.key_type AS stored_key_type,
            allk.key_value AS stored_key_value
       FROM matched mat
       JOIN mtg_platform_keys allk ON allk.meeting_id = mat.meeting_id
      ORDER BY mat.meeting_id, allk.key_type, allk.key_value`,
    [params.tenantId, params.jurisdiction, params.bodySlug, keyTypes, keyValues],
  );
  const foundReqKeys = new Set<string>();
  const allStoredKeys = new Set<string>();
  const byMeeting = new Map<
    number,
    { readonly date: string; readonly isPrimary: boolean; readonly keys: Set<string> }
  >();
  for (const row of result.rows) {
    const reqKey = decodePlatformKey(
      { key_type: row["req_key_type"], key_value: row["req_key_value"] },
      "resolveTargetedMeetings.req",
    );
    foundReqKeys.add(knownPlatformKeyMember(reqKey.keyType, reqKey.keyValue));
    const meetingId = requireNumber(row["meeting_id"], "resolveTargetedMeetings.meeting_id");
    const date = requireString(row["date"], "resolveTargetedMeetings.date");
    const isPrimary = requireBoolean(row["is_primary"], "resolveTargetedMeetings.is_primary");
    const storedKey = decodePlatformKey(
      { key_type: row["stored_key_type"], key_value: row["stored_key_value"] },
      "resolveTargetedMeetings.stored",
    );
    const storedMember = knownPlatformKeyMember(storedKey.keyType, storedKey.keyValue);
    allStoredKeys.add(storedMember);
    const entry = byMeeting.get(meetingId);
    if (entry === undefined) {
      byMeeting.set(meetingId, { date, isPrimary, keys: new Set([storedMember]) });
    } else {
      entry.keys.add(storedMember);
    }
  }
  const meetings: ResolvedTargetedMeeting[] = [...byMeeting.entries()].map(
    ([meetingId, info]) =>
      Object.freeze({
        meetingId,
        date: info.date,
        isPrimary: info.isPrimary,
        storedKeys: Object.freeze([...info.keys]),
      }),
  );
  const missingKeys = params.platformKeys.filter((k) => !foundReqKeys.has(k));
  return Object.freeze({
    meetings: Object.freeze(meetings),
    allStoredKeys: Object.freeze(allStoredKeys),
    missingKeys: Object.freeze(missingKeys),
  });
}
