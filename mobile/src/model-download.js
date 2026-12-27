export const MODEL_FILES = ['gallery.json', 'gallery.bin', 'ecapa.onnx'];

const fileLabels = {
  'gallery.json': 'Reciter names',
  'gallery.bin': 'Voice library',
  'ecapa.onnx': 'Voice recognition model'
};

const megabytes = bytes => (bytes / 1_000_000).toFixed(1);

export class ModelSetupError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'ModelSetupError';
  }
}

// Files are processed in order. The total is known once the final file supplies
// its expected download size; until then, report real bytes and the file count.
export function createModelDownloadProgress(update) {
  let completedBytes = 0;
  let completedFiles = 0;
  let downloading = false;
  let lastUpdate = '';

  function report(name, received = 0, expected = 0) {
    downloading = true;
    const currentBytes = Number.isFinite(received) ? Math.max(0, received) : 0;
    const bytes = completedBytes + currentBytes;
    const position = `File ${completedFiles + 1} of ${MODEL_FILES.length}`;
    const totalKnown = completedFiles === MODEL_FILES.length - 1 && Number.isFinite(expected) && expected > 0 && currentBytes <= expected;
    const total = completedBytes + expected;
    // Reserve 100% for a completed, successfully received final file.
    const fraction = totalKnown ? Math.min(0.99, bytes / total) : null;
    const detail = totalKnown
      ? `${Math.floor(fraction * 100)}% · ${megabytes(bytes)} of ${megabytes(total)} MB ready · ${position}`
      : `${fileLabels[name]} · ${position} · ${megabytes(bytes)} MB received or cached`;
    // Avoid dispatching a render for every network chunk.
    const key = totalKnown ? `${name}:${expected}:${Math.floor(fraction * 100)}` : `${name}:${Math.floor(bytes / 250_000)}`;
    if (key !== lastUpdate) {
      lastUpdate = key;
      update('Downloading voice model', detail, fraction, 'download');
    }
  }

  function complete(bytes) {
    completedBytes += bytes;
    completedFiles += 1;
    if (downloading && completedFiles === MODEL_FILES.length) {
      const size = megabytes(completedBytes);
      update('Downloading voice model', `100% · ${size} of ${size} MB · All model files ready`, 1, 'download');
    }
  }

  return {report, complete};
}
