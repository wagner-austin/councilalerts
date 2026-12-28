const EXTENSIONLESS_DOCUMENT_HANDLER_PATTERNS: readonly RegExp[] = Object.freeze([

  /\/civica\/filebank\/blobdload\.asp(\?|$)/i,
]);

const DOCUMENT_EXTENSION_PATTERN: RegExp =
  /\.(pdf|docx?|xlsx?|pptx?)(\?|#|$)/i;

export function isMeetingDocumentName(name: string): boolean {
  return DOCUMENT_EXTENSION_PATTERN.test(name);
}

export function isMeetingDocumentUrl(url: string): boolean {
  if (isMeetingDocumentName(url)) return true;
  for (const pattern of EXTENSIONLESS_DOCUMENT_HANDLER_PATTERNS) {
    if (pattern.test(url)) return true;
  }
  return false;
}
