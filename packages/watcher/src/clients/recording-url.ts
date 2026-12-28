const RECORDING = /^https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|live\/)|youtu\.be\/)/;

export function isYouTubeRecordingUrl(href: string): boolean {
  return RECORDING.test(href);
}
