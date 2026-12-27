export const RATE = 16_000;
export const EXCERPT_SECONDS = 27;
export const RECORD_SECONDS = 12;
export const MAX_FILE_SECONDS = 5 * 60;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export function checkFileSize(size) {
  if (!Number.isFinite(size) || size <= 0) throw new Error('Choose a readable audio clip.');
  if (size > MAX_FILE_BYTES) throw new Error('This file is too large. Choose an audio clip of 25 MB or less.');
}

export function checkDuration(duration) {
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not determine the audio length. Try an MP3 or WAV clip.');
  if (duration > MAX_FILE_SECONDS) throw new Error('This file is too long. Choose an audio clip of 5 minutes or less.');
}
