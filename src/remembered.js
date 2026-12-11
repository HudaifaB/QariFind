// Versioned with the pinned model and gallery projection. Bump this key if either changes.
export const REMEMBERED_KEY = 'qarifind-reciter-references-v1';
export const RECITER_LIMIT = 30;
const REFERENCE_LIMIT = 3;
const MAX_DIM = 192;

export function readRemembered(storage) {
  try {
    const value = JSON.parse(storage.getItem(REMEMBERED_KEY));
    if (!Array.isArray(value)) return [];
    return value.filter(entry => typeof entry?.name === 'string' && entry.name.trim() &&
      entry.name.length <= 120 && Array.isArray(entry.vectors) &&
      entry.vectors.length > 0 && entry.vectors.length <= REFERENCE_LIMIT &&
      entry.vectors.every(validVector)).slice(0, RECITER_LIMIT);
  } catch {
    return [];
  }
}

function validVector(vector) {
  return Array.isArray(vector) && vector.length > 0 && vector.length <= MAX_DIM &&
    vector.every(Number.isFinite) && Math.abs(Math.hypot(...vector) - 1) < 0.001;
}

export function reciterKey(name) {
  return name.trim().normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
}

export function rememberReciter(storage, name, voiceReference) {
  name = name.trim();
  if (!name || name.length > 120 || !validVector(voiceReference)) return 'invalid';
  // Verify storage can be read before writing, so disabled storage can't be mistaken for an empty library.
  try {
    storage.getItem(REMEMBERED_KEY);
    const entries = readRemembered(storage);
    const entry = entries.find(item => reciterKey(item.name) === reciterKey(name));
    if (!entry && entries.length >= RECITER_LIMIT) return 'full';
    if (entry) entry.vectors = [...entry.vectors.slice(1 - REFERENCE_LIMIT), voiceReference];
    else entries.push({name, vectors:[voiceReference]});
    storage.setItem(REMEMBERED_KEY, JSON.stringify(entries));
    return 'saved';
  } catch {
    return 'unavailable';
  }
}

export function forgetReciter(storage, name) {
  try {
    storage.getItem(REMEMBERED_KEY);
    const entries = readRemembered(storage).filter(entry => reciterKey(entry.name) !== reciterKey(name));
    if (entries.length) storage.setItem(REMEMBERED_KEY, JSON.stringify(entries));
    else storage.removeItem(REMEMBERED_KEY);
    return true;
  } catch {
    return false;
  }
}
