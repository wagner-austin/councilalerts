import type { MediaUnavailableReason } from "@councilalerts/civic-sources";

export class UpstreamMediaUnavailableError extends Error {
  public readonly reason: MediaUnavailableReason;
  public readonly status: number;
  public readonly itemKey: string;
  public readonly url: string;

  public constructor(
    message: string,
    reason: MediaUnavailableReason,
    status: number,
    itemKey: string,
    url: string,
  ) {
    super(message);
    this.name = "UpstreamMediaUnavailableError";
    this.reason = reason;
    this.status = status;
    this.itemKey = itemKey;
    this.url = url;
  }
}
