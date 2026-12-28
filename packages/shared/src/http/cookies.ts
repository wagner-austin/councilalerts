export function cookieHeaderFromSetCookies(setCookies: readonly string[]): string {
  return setCookies
    .map((cookie) => {
      const semi = cookie.indexOf(";");
      return (semi === -1 ? cookie : cookie.slice(0, semi)).trim();
    })
    .filter((cookie) => cookie.length > 0)
    .join("; ");
}

export function mergeCookieHeader(existing: string, setCookies: readonly string[]): string {
  const jar = new Map<string, string>();
  const absorb = (pair: string): void => {
    const eq = pair.indexOf("=");
    const name = pair.slice(0, eq).trim();
    if (eq === -1 || name === "") {
      return;
    }
    jar.set(name, pair.slice(eq + 1).trim());
  };
  for (const pair of existing.split(";")) {
    absorb(pair);
  }
  for (const pair of cookieHeaderFromSetCookies(setCookies).split(";")) {
    absorb(pair);
  }
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}
