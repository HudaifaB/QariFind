import {RATE} from '../mobile/src/audio-limits.js';
export {RATE};
export const WINDOW = RATE * 6;

export function selectWindows(samples) {
  const starts = [];
  for (let start = 0; start + WINDOW <= samples.length; start += RATE * 3) {
    let power = 0;
    for (let i = start; i < start + WINDOW; i++) power += samples[i] ** 2;
    const rms = Math.sqrt(power / WINDOW);
    if (rms >= 0.003) starts.push({start, rms});
  }
  const peak = Math.max(0, ...starts.map(({rms}) => rms));
  return starts.filter(({rms}) => rms >= peak * 0.2).slice(0, 8).map(({start}) => start);
}

function normalized(vector) {
  const length = Math.hypot(...vector);
  if (!length || !Number.isFinite(length)) throw new Error('Model returned an invalid voiceprint.');
  return vector.map(value => value / length);
}

export function parseGallery(meta, bytes) {
  const {dim, proj_k, n, people, person_index, names, names_en} = meta;
  if (dim !== 192 || !Number.isInteger(proj_k) || proj_k < 1 || proj_k > dim ||
      !Number.isInteger(n) || n < 1 || !people?.length || person_index?.length !== n ||
      !person_index.every(i => Number.isInteger(i) && i >= 0 && i < people.length) ||
      names?.length !== people.length || names_en?.length !== people.length ||
      bytes.byteLength !== 4 * (dim + dim * proj_k + n * proj_k)) {
    throw new Error('The downloaded voiceprint library is incompatible.');
  }
  const floats = new Float32Array(bytes);
  const endProjection = dim + dim * proj_k;
  return {meta, center:floats.subarray(0, dim), projection:floats.subarray(dim, endProjection), centroids:floats.subarray(endProjection)};
}

export function projectEmbeddings(gallery, embeddings) {
  const {meta: {dim, proj_k:k}, center, projection} = gallery;
  if (!embeddings.length) throw new Error('No voiceprints to compare.');
  return embeddings.map(embedding => {
    if (embedding.length !== dim) throw new Error('Unexpected voiceprint size.');
    const unit = normalized(embedding);
    const reduced = new Float64Array(k);
    for (let d = 0; d < dim; d++) {
      const centered = unit[d] - center[d];
      const offset = d * k;
      for (let j = 0; j < k; j++) reduced[j] += centered * projection[offset + j];
    }
    return normalized(reduced);
  });
}

export function referenceFromProjections(projected) {
  if (!projected.length) return null;
  const average = new Float64Array(projected[0].length);
  for (const vector of projected) {
    for (let i = 0; i < average.length; i++) average[i] += vector[i] / projected.length;
  }
  if (Math.hypot(...average) < 0.001) return null;
  return Array.from(normalized(average));
}

export function rankProjected(gallery, projected) {
  const {meta: {proj_k:k, n, people, person_index, names, names_en}, centroids} = gallery;
  const scores = new Float64Array(people.length);
  const byPerson = new Float64Array(people.length);
  for (const vector of projected) {
    byPerson.fill(-1);
    for (let i = 0; i < n; i++) {
      let dot = 0;
      const offset = i * k;
      for (let j = 0; j < k; j++) dot += vector[j] * centroids[offset + j];
      const person = person_index[i];
      byPerson[person] = Math.max(byPerson[person], dot);
    }
    for (let i = 0; i < scores.length; i++) scores[i] += byPerson[i] / projected.length;
  }
  return Array.from(scores, (score,i) => ({score,name:names_en[i] || names[i],arabic:names[i],id:people[i]}))
    .sort((a,b) => b.score - a.score);
}

export function rank(gallery, embeddings) {
  return rankProjected(gallery, projectEmbeddings(gallery, embeddings));
}

export function rankRemembered(entries, projected, references = []) {
  if (!projected.length) return [];
  const dim = projected[0].length;
  const byId = new Map(references.map(reciter => [reciter.id,reciter]));
  return entries.flatMap(({name, vectors, referenceId}) => {
    const compatible = vectors.filter(vector => vector.length === dim);
    if (!compatible.length) return [];
    const score = projected.reduce((sum, query) => sum + Math.max(...compatible.map(vector =>
      query.reduce((dot, value, i) => dot + value * vector[i], 0)
    )), 0) / projected.length;
    const reference = byId.get(referenceId);
    if (reference) return [{...reference,score,remembered:true}];
    return [{score, name, id:`local:${name}`, remembered:true}];
  }).sort((a,b) => b.score - a.score);
}

export function chooseMatch(galleryResult, rememberedRanked, sameReciter, minLocalScore = 0.60) {
  const local = decide(rememberedRanked, {minScore:minLocalScore, minGap:0.05});
  if (!local.accepted) return galleryResult;
  // Keep an already-confident gallery match unless the local result clearly wins.
  if (galleryResult.accepted &&
      ((galleryResult.first.id && galleryResult.first.id === local.first.id) ||
       (!local.first.id && sameReciter(galleryResult.first.name, local.first.name)) ||
       local.first.score < galleryResult.first.score + 0.05)) return galleryResult;
  return local;
}

// Conservative MVP defaults; these are not calibrated probabilities.
export function decide(ranked, {minScore = 0.45, minGap = 0.035} = {}) {
  const [first, second] = ranked;
  const gap = first && second ? first.score - second.score : Infinity;
  const accepted = Boolean(first && Number.isFinite(first.score) && first.score >= minScore && gap >= minGap);
  return {accepted, first, gap};
}
