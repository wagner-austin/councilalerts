export function servedLink(text: string | null): string | null {
  const link = text === null ? "" : text.trim();
  return link === "" ? null : link;
}

export function assertLinkNotBlank(url: string | null, where: string): void {
  if (url !== null && url.trim() === "") {
    throw new Error(
      `MEETING_URL_BLANK: ${where} is ${JSON.stringify(url)}, a link the platform did not serve; ` +
        `read a blank served link as null in the client's decoder (servedLink).`,
    );
  }
}
