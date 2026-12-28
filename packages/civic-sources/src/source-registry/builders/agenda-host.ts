import { AgendaHost } from "../types/agenda-host.js";

export interface AgendaCenterAgendaHostArgs {

  readonly baseUrl: string;

  readonly categoryId: number;
}

export interface OpenCitiesAgendaHostArgs {

  readonly baseUrl: string;

  readonly meetingsPath: string;
}

export function agendaCenterAgendaHostSourceConfig(
  host: AgendaCenterAgendaHostArgs | undefined,
): Readonly<Record<string, unknown>> {
  return host === undefined
    ? {}
    : {
      agendaHost: AgendaHost.CivicPlusAgendaCenter,
      agendaCenterBaseUrl: host.baseUrl,
      agendaCenterCategoryId: host.categoryId,
    };
}

export function openCitiesAgendaHostSourceConfig(
  host: OpenCitiesAgendaHostArgs | undefined,
): Readonly<Record<string, unknown>> {
  return host === undefined
    ? {}
    : {
      agendaHost: AgendaHost.OpenCities,
      openCitiesBaseUrl: host.baseUrl,
      openCitiesMeetingsPath: host.meetingsPath,
    };
}
