export const TRANSCRIPT_NOTICE =
  "Transcripts are automatic, don't cover every meeting, and can contain mistakes, especially in names; check the recording before quoting.";

export function transcriptNoticeForCategory(category: string): string | null {
  return category.endsWith(".transcript") ? TRANSCRIPT_NOTICE : null;
}
