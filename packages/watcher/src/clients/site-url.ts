export function resolveSiteUrl(root: string, href: string): string {
  return new URL(href, `${root}/`).toString();
}
