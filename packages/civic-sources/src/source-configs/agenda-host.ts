import { z } from "zod";
import { AgendaHost } from "../source-registry/types/agenda-host.js";
import { parseStrictSourceConfig } from "./_primitives.js";

export interface AgendaCenterAgendaHost {
  readonly platform: AgendaHost.CivicPlusAgendaCenter;
  readonly baseUrl: string;
  readonly categoryId: number;
}

export interface OpenCitiesAgendaHost {
  readonly platform: AgendaHost.OpenCities;
  readonly baseUrl: string;
  readonly meetingsPath: string;
}

export const AGENDA_CENTER_HOST_WIRE_FIELDS = {
  agendaHost: z.string().optional(),
  agendaCenterBaseUrl: z.string().optional(),
  agendaCenterCategoryId: z.number().finite().optional(),
} as const;

export const OPEN_CITIES_HOST_WIRE_FIELDS = {
  agendaHost: z.string().optional(),
  openCitiesBaseUrl: z.string().optional(),
  openCitiesMeetingsPath: z.string().optional(),
} as const;

const AgendaCenterHostFragmentSchema = z.object(AGENDA_CENTER_HOST_WIRE_FIELDS);
const OpenCitiesHostFragmentSchema = z.object(OPEN_CITIES_HOST_WIRE_FIELDS);

function assertAcceptedAgendaHost(
  declared: string,
  accepted: AgendaHost,
  platform: string,
): void {
  const hosts: readonly string[] = Object.values(AgendaHost);
  if (!hosts.includes(declared)) {
    throw new Error(
      `AGENDA_HOST_UNKNOWN: sourceConfig.agendaHost is "${declared}"; the hosts are "${hosts.join('", "')}"`,
    );
  }
  if (declared !== accepted) {
    throw new Error(
      `AGENDA_HOST_UNSUPPORTED: a ${platform} source reads agendaHost "${accepted}", not "${declared}"`,
    );
  }
}

export function decodeAgendaCenterAgendaHost(
  sourceConfig: Readonly<Record<string, unknown>>,
  platform: string,
): AgendaCenterAgendaHost | null {
  const parsed = parseStrictSourceConfig(AgendaCenterHostFragmentSchema, sourceConfig);
  if (parsed.agendaHost === undefined) return null;
  assertAcceptedAgendaHost(parsed.agendaHost, AgendaHost.CivicPlusAgendaCenter, platform);
  if (parsed.agendaCenterBaseUrl === undefined) {
    throw new Error("sourceConfig.agendaCenterBaseUrl: required when agendaHost is declared");
  }
  if (parsed.agendaCenterCategoryId === undefined) {
    throw new Error("sourceConfig.agendaCenterCategoryId: required when agendaHost is declared");
  }
  return {
    platform: AgendaHost.CivicPlusAgendaCenter,
    baseUrl: parsed.agendaCenterBaseUrl,
    categoryId: parsed.agendaCenterCategoryId,
  };
}

export function decodeOpenCitiesAgendaHost(
  sourceConfig: Readonly<Record<string, unknown>>,
): OpenCitiesAgendaHost | null {
  const parsed = parseStrictSourceConfig(OpenCitiesHostFragmentSchema, sourceConfig);
  if (parsed.agendaHost === undefined) return null;
  assertAcceptedAgendaHost(parsed.agendaHost, AgendaHost.OpenCities, "Laserfiche portal");
  if (parsed.openCitiesBaseUrl === undefined) {
    throw new Error("sourceConfig.openCitiesBaseUrl: required when agendaHost is declared");
  }
  if (parsed.openCitiesMeetingsPath === undefined) {
    throw new Error("sourceConfig.openCitiesMeetingsPath: required when agendaHost is declared");
  }
  return {
    platform: AgendaHost.OpenCities,
    baseUrl: parsed.openCitiesBaseUrl,
    meetingsPath: parsed.openCitiesMeetingsPath,
  };
}
