import {reciterKey, rememberedKey} from '../mobile/src/reciter-directory.js';
export {reciterKey, rememberedKey};
// Versioned with the pinned model and gallery projection. Bump this key if either changes.
export const REMEMBERED_KEY = 'qarifind-reciter-references-v1';
export const RECITER_LIMIT = 30;
const REFERENCE_LIMIT = 3;
const MAX_DIM = 192;

export function inspectRemembered(storage) {
  let raw;
  try { raw = storage.getItem(REMEMBERED_KEY); }
  catch { return {status:'unavailable',entries:[]}; }
  if (raw == null) return {status:'ready',entries:[]};
  try {
    const stored = JSON.parse(raw);
    if (!Array.isArray(stored)) return {status:'corrupt',entries:[]};
    const valid = stored.filter(entry => typeof entry?.name === 'string' && entry.name.trim() &&
      entry.name.length <= 120 && validReferenceId(entry.referenceId) && Array.isArray(entry.vectors) &&
      entry.vectors.length > 0 && entry.vectors.length <= REFERENCE_LIMIT &&
      entry.vectors.every(validVector));
    const entries = valid.slice(0, RECITER_LIMIT);
    const uniqueNames = new Set(entries.map(rememberedKey)).size === entries.length;
    return {status:entries.length === stored.length && uniqueNames ? 'ready' : 'corrupt',entries};
  } catch {
    return {status:'corrupt',entries:[]};
  }
}

export function readRemembered(storage) {
  const {status,entries} = inspectRemembered(storage);
  return status === 'ready' ? entries : [];
}

export function rememberedStorageMessage(status) {
  if (status === 'corrupt') return 'Some saved voiceprints could not be read. Existing data has been kept. Saved voiceprints are skipped during searches, and changes are paused to protect your library.';
  if (status === 'unavailable') return 'Voiceprint storage is unavailable. Check your device or browser storage, then reopen Remembered reciters to retry.';
  return '';
}

function validVector(vector) {
  return Array.isArray(vector) && vector.length > 0 && vector.length <= MAX_DIM &&
    vector.every(Number.isFinite) && Math.abs(Math.hypot(...vector) - 1) < 0.001;
}

function validReferenceId(id) {
  return id === undefined || (typeof id === 'string' && id.length > 0 && id.length <= 120 && !id.startsWith('local:'));
}

export function rememberReciter(storage, name, voiceReference, referenceId) {
  name = name.trim();
  if (!name || name.length > 120 || !validVector(voiceReference) || !validReferenceId(referenceId)) return 'invalid';
  const {status,entries} = inspectRemembered(storage);
  if (status !== 'ready') return status;
  const key = rememberedKey({name,referenceId});
  const matchesReference = entry => entry.vectors.some(vector =>
    vector.length === voiceReference.length && vector.every((value,index) => value === voiceReference[index]));
  const duplicates = entries.filter(matchesReference);
  if (duplicates.some(entry => rememberedKey(entry) !== key)) return 'conflict';
  if (duplicates.length) return 'duplicate';
  const entry = entries.find(item => rememberedKey(item) === key);
  if (!entry && entries.length >= RECITER_LIMIT) return 'full';
  if (entry) entry.vectors = [...entry.vectors.slice(1 - REFERENCE_LIMIT), voiceReference];
  else entries.push({name, ...(referenceId ? {referenceId} : {}), vectors:[voiceReference]});
  try {
    storage.setItem(REMEMBERED_KEY, JSON.stringify(entries));
    return 'saved';
  } catch {
    return 'unavailable';
  }
}

export function forgetReciter(storage, name, expectedVectors, referenceId) {
  const {status,entries} = inspectRemembered(storage);
  if (status !== 'ready') return false;
  const key = rememberedKey({name,referenceId});
  const selected = entries.find(entry => rememberedKey(entry) === key);
  if (expectedVectors && (!selected || JSON.stringify(selected.vectors) !== JSON.stringify(expectedVectors))) return false;
  const remaining = entries.filter(entry => rememberedKey(entry) !== key);
  try {
    if (remaining.length) storage.setItem(REMEMBERED_KEY, JSON.stringify(remaining));
    else storage.removeItem(REMEMBERED_KEY);
    return true;
  } catch {
    return false;
  }
}
