// The catalogue comes from the same pinned gallery used for recognition.
export function referenceDirectory(meta) {
  return meta.people.map((id, i) => ({id, name:meta.names_en[i] || meta.names[i], arabic:meta.names[i]}));
}

export function reciterKey(name) {
  return name.trim().normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
}

export function rememberedKey(entry) {
  return entry.referenceId ? 'reference:' + entry.referenceId : 'local:' + reciterKey(entry.name);
}

function words(value) {
  return (value || '').normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/[أإآٱ]/g, 'ا').replace(/[ىی]/g, 'ي').replace(/ک/g, 'ك').replace(/ة/g, 'ه')
    .replace(/\p{P}|\p{S}/gu, ' ').split(/\s+/).filter(Boolean);
}

function editDistance(a, b) {
  let previous = Array.from({length:b.length + 1}, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const row = [i + 1];
    for (let j = 0; j < b.length; j++) {
      row.push(Math.min(previous[j + 1] + 1, row[j] + 1, previous[j] + Number(a[i] !== b[j])));
    }
    previous = row;
  }
  return previous[b.length];
}

function similarity(query, candidate) {
  const terms = words(query), target = words(candidate);
  if (!terms.length || !target.length) return 0;
  const a = terms.join(' '), b = target.join(' ');
  if (a === b) return 1;
  if (a.length < 4) return 0;
  const compactA = terms.join(''), compactB = target.join('');
  const whole = 1 - editDistance(compactA, compactB) / Math.max(compactA.length, compactB.length);
  let matched = 0;
  const remaining = [...target];
  for (const term of terms) {
    let closest = -1, best = 0;
    for (let i = 0; i < remaining.length; i++) {
      const word = remaining[i];
      const score = word === term ? 1 : Math.min(word.length, term.length) >= 4
        ? 1 - editDistance(term, word) / Math.max(term.length, word.length) : 0;
      if (score > best) {closest = i; best = score;}
    }
    if (best >= .7) {
      matched += best;
      remaining.splice(closest, 1);
    }
  }
  // Partial names should have more than one shared word, or a distinctive
  // single word of at least five characters. Never link automatically.
  const partial = terms.length === 1
    ? (a.length >= 5 && matched >= .8 ? .72 + matched * .1 : 0)
    : (matched >= 1.5 && matched / terms.length >= .65 ? .72 + .18 * matched / terms.length : 0);
  return Math.max(whole >= .8 ? whole : 0, partial);
}

export function similarReciters(query, references = [], remembered = []) {
  const candidates = new Map();
  for (const reciter of references) {
    candidates.set('reference:' + reciter.id, {...reciter,referenceId:reciter.id,source:'Reference library'});
  }
  for (const entry of remembered) {
    const key = rememberedKey(entry);
    const previous = candidates.get(key);
    candidates.set(key, {...(previous || {name:entry.name,referenceId:entry.referenceId}),source:previous ? 'Reference library · remembered' : 'Remembered reciters'});
  }
  return [...candidates.entries()].map(([key, candidate]) => ({
    ...candidate,key,score:Math.max(similarity(query,candidate.name), similarity(query,candidate.arabic))
  })).filter(candidate => candidate.score >= .8)
    .sort((a,b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 5);
}

export function referenceInitials(name) {
  const tokens = (name || '').trim().split(/\s+/).filter(Boolean);
  const first = tokens[0]?.[0] || '';
  const last = tokens.length > 1 ? tokens[tokens.length - 1][0] : '';
  return (first + last).toUpperCase();
}
