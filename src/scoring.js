export const RATE = 16_000;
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

export function rank(gallery, embeddings) {
  const {meta, center, projection, centroids} = gallery;
  const {dim, proj_k:k, n, people, person_index, names, names_en} = meta;
  if (!embeddings.length) throw new Error('No voiceprints to compare.');
  const scores = new Float64Array(people.length);
  for (const embedding of embeddings) {
    if (embedding.length !== dim) throw new Error('Unexpected voiceprint size.');
    const unit = normalized(embedding);
    const reduced = new Float64Array(k);
    for (let j = 0; j < k; j++) {
      for (let d = 0; d < dim; d++) reduced[j] += (unit[d] - center[d]) * projection[d * k + j];
    }
    const projected = normalized(reduced);
    const byPerson = new Float64Array(people.length).fill(-1);
    for (let i = 0; i < n; i++) {
      let dot = 0;
      for (let j = 0; j < k; j++) dot += projected[j] * centroids[i * k + j];
      const person = person_index[i];
      byPerson[person] = Math.max(byPerson[person], dot);
    }
    for (let i = 0; i < scores.length; i++) scores[i] += byPerson[i] / embeddings.length;
  }
  return Array.from(scores, (score,i) => ({score,name:names_en[i] || names[i],arabic:names[i],id:people[i]}))
    .sort((a,b) => b.score - a.score);
}

// Conservative MVP defaults; these are not calibrated probabilities.
export function decide(ranked, {minScore = 0.45, minGap = 0.035} = {}) {
  const [first, second] = ranked;
  const gap = first && second ? first.score - second.score : Infinity;
  const accepted = Boolean(first && Number.isFinite(first.score) && first.score >= minScore && gap >= minGap);
  return {accepted, first, gap};
}
