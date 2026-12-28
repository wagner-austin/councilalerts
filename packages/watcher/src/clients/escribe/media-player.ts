import type { HttpClient } from "@councilalerts/shared";
import { MeetingPlatform, requireMatchGroup } from "@councilalerts/shared";

import { OPEN_DOWNLOAD_ACCESS, MediaUnavailableReason } from "@councilalerts/civic-sources";
import { loadHtml } from "../html-dom.js";
import { UpstreamMediaUnavailableError } from "../media-unavailable.js";
import { provesPageAbsent } from "../page-absent.js";
import type { AudioMediaResolution } from "../platform-media-resolver.js";

export const ISI_PROGRESSIVE_HOST = "video.isilive.ca";

const _PLAYER_URL_PATTERN: RegExp =
  /^https?:\/\/pub-([a-z0-9-]+)\.escribemeetings\.com\/Players\/ISIStandAlonePlayer\.aspx\?(?:[^#]*&)?Id=([0-9A-Fa-f-]+)(?:[&#]|$)/;

export interface EScribePlayerUrl {
  readonly tenant: string;
  readonly playerId: string;
}

export function parseEScribePlayerUrl(rawUrl: string): EScribePlayerUrl | null {
  const match = _PLAYER_URL_PATTERN.exec(rawUrl);
  if (match === null) return null;
  return Object.freeze({ tenant: requireMatchGroup(match, 1), playerId: requireMatchGroup(match, 2) });
}

export interface IsiPlayerFile {
  readonly kind: "file";
  readonly clientId: string;
  readonly fileName: string;
}

export interface IsiPlayerNoFile {
  readonly kind: "no-file";
}

export interface IsiPlayerAbsent {
  readonly kind: "no-player";
}

function _attribute(value: string | undefined): string {
  return value === undefined ? "" : value.trim();
}

export function readIsiPlayerFile(html: string): IsiPlayerFile | IsiPlayerNoFile | IsiPlayerAbsent {
  const player = loadHtml(html)("div#isi_player").first();
  if (player.length === 0) return Object.freeze({ kind: "no-player" });
  const clientId = _attribute(player.attr("data-client_id"));
  const fileName = _attribute(player.attr("data-file_name"));
  if (clientId.length === 0 || fileName.length === 0) return Object.freeze({ kind: "no-file" });
  return Object.freeze({ kind: "file", clientId, fileName });
}

export function buildIsiProgressiveUrl(clientId: string, fileName: string): string {
  const segments = [clientId, ...fileName.split("/")];
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error(
      `ISI_FILE_NAME_UNADDRESSABLE: client ${JSON.stringify(clientId)} and file ${JSON.stringify(fileName)} ` +
        `hold an empty, "." or ".." segment, which a URL resolves away`,
    );
  }
  const path = fileName.split("/").map(encodeURIComponent).join("/");
  return `https://${ISI_PROGRESSIVE_HOST}/${encodeURIComponent(clientId)}/${path}`;
}

export interface EScribeMediaPlayerClient {
  readonly platform: MeetingPlatform.Escribe;
  readonly city: string;
  readonly resolveMediaUrl: (rawUrl: string) => Promise<AudioMediaResolution>;
}

export function createRealEScribeMediaPlayerClient(
  client: HttpClient,
  baseUrl: string,
  tenant: string,
): EScribeMediaPlayerClient {
  const resolveMediaUrl = async (rawUrl: string): Promise<AudioMediaResolution> => {
    const parsed = parseEScribePlayerUrl(rawUrl);
    if (parsed === null) {
      throw new Error(`EScribeMediaPlayerClient.resolveMediaUrl: not an eScribe player URL: ${JSON.stringify(rawUrl)}`);
    }
    if (parsed.tenant !== tenant) {
      throw new Error(
        `EScribeMediaPlayerClient.resolveMediaUrl: ${JSON.stringify(rawUrl)} names tenant ` +
          `${JSON.stringify(parsed.tenant)}, not the resolver's ${JSON.stringify(tenant)}; cross-tenant routing is a caller bug`,
      );
    }
    const pageUrl = `${baseUrl}/Players/ISIStandAlonePlayer.aspx?Id=${parsed.playerId}`;
    const response = await client.get(pageUrl);
    if (provesPageAbsent(response.status)) {
      throw new UpstreamMediaUnavailableError(
        `EScribeMediaPlayerClient.resolveMediaUrl: the player page answered HTTP ${String(response.status)} ` +
          `for ${JSON.stringify(pageUrl)}; eScribe has no player for this meeting and a retry cannot change that`,
        MediaUnavailableReason.PlayerPageAbsent,
        response.status,
        parsed.playerId,
        pageUrl,
      );
    }
    if (response.status !== 200) {
      throw new Error(
        `EScribeMediaPlayerClient.resolveMediaUrl: the player page answered HTTP ${String(response.status)} for ${JSON.stringify(pageUrl)}`,
      );
    }
    const file = readIsiPlayerFile(response.body);
    if (file.kind === "no-player") {
      throw new Error(
        `EScribeMediaPlayerClient.resolveMediaUrl: ${JSON.stringify(pageUrl)} carries no div#isi_player ` +
          `(a template this parser does not know: re-read the page)`,
      );
    }
    if (file.kind === "no-file") {
      throw new UpstreamMediaUnavailableError(
        `EScribeMediaPlayerClient.resolveMediaUrl: ${JSON.stringify(pageUrl)}'s player names no recorded file; ` +
          `ISI holds no recording for this meeting`,
        MediaUnavailableReason.NoArchivedStream,
        response.status,
        parsed.playerId,
        pageUrl,
      );
    }
    return Object.freeze({
      kind: "audio",
      url: buildIsiProgressiveUrl(file.clientId, file.fileName),
      access: OPEN_DOWNLOAD_ACCESS,
    });
  };
  return Object.freeze({ platform: MeetingPlatform.Escribe, city: tenant, resolveMediaUrl });
}
