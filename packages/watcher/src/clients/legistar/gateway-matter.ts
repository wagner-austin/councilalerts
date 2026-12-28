import { requireMatchGroup } from "@councilalerts/shared";

const GATEWAY_MATTER_LINK = /\/gateway\.aspx\?m=l&id=\/?matter\.aspx\?key=(\d+)$/i;

export function legistarGatewayMatterId(url: string): number | null {
  const match = GATEWAY_MATTER_LINK.exec(url);
  return match === null ? null : Number(requireMatchGroup(match, 1));
}
