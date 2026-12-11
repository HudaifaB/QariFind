import * as ort from 'onnxruntime-web/wasm';
import mjs from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import wasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import {RATE, WINDOW, selectWindows, parseGallery, projectEmbeddings, referenceFromProjections, rankProjected, rankRemembered, chooseMatch, decide} from './scoring.js';
import {reciterKey} from './remembered.js';

const MODEL_ROOT = (import.meta.env.VITE_MODEL_ROOT || 'https://huggingface.co/KhadijaYahya/quraa-models/resolve/2a252388866d813acb7cc73e73f945caf62946d3').replace(/\/$/, '');
const CACHE = 'qarifind-model-v1';
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = {mjs, wasm};

async function asset(name, progress) {
  const url = new URL(MODEL_ROOT + '/' + name, location.href);
  const cache = await globalThis.caches?.open(CACHE).catch(() => null);
  const entry = await cache?.match(url).catch(() => null);
  if (entry) return entry.arrayBuffer();
  const response = await fetch(url, {credentials:'omit', referrerPolicy:'no-referrer'});
  if (!response.ok) throw new Error('Could not download the model files. Check your connection and try again.');
  let result;
  if (progress && response.body) {
    const total = Number(response.headers.get('content-length')) || 0;
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      progress(received,total);
    }
    result = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk,offset); offset += chunk.length; }
    result = result.buffer;
  } else result = await response.arrayBuffer();
  await cache?.put(url, new Response(result)).catch(() => {});
  return result;
}

let loaded;
function load(update) {
  loaded ??= Promise.all([
    asset('gallery.json'), asset('gallery.bin'),
    asset('ecapa.onnx', (got,total) => update('Downloading model', 'Only the first search needs the full download.', total ? got / total : null))
  ]).then(async ([metadata, binary, model]) => {
    update('Preparing the model', 'The voice comparison runs on your device.');
    const gallery = parseGallery(JSON.parse(new TextDecoder().decode(metadata)), binary);
    const session = await ort.InferenceSession.create(model, {executionProviders:['wasm']});
    return {gallery,session};
  }).catch(error => { loaded = undefined; throw error; });
  return loaded;
}

export async function decode(blob) {
  if (blob.size > 25 * 1024 * 1024) throw new Error('Choose a shorter clip under 25 MB.');
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error('This browser doesn’t support audio decoding.');
  const ctx = new Ctx({sampleRate:RATE});
  try {
    let decoded;
    try { decoded = await ctx.decodeAudioData(await blob.arrayBuffer()); }
    catch { throw new Error('This browser couldn’t read that clip. Try MP3, WAV, or an audio recording from this browser.'); }
    if (decoded.sampleRate !== RATE) throw new Error('Try a current version of Safari, Chrome, or Firefox.');
    // Ignore the tail: a short representative excerpt is the only part we analyze.
    const samples = new Float32Array(Math.min(decoded.length, RATE * 27));
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const channel = decoded.getChannelData(c);
      for (let i = 0; i < samples.length; i++) samples[i] += channel[i] / decoded.numberOfChannels;
    }
    return samples;
  } finally { await ctx.close().catch(() => {}); }
}

export async function identify(samples, update, remembered = []) {
  if (samples.length < WINDOW) return {reason:'Choose a clip with at least six seconds of recitation.'};
  const starts = selectWindows(samples);
  if (!starts.length) return {reason:'The clip was too quiet. Try a clearer recording closer to the speaker.'};
  update('Loading the model','This may take a moment on the first search.');
  const {gallery,session} = await load(update);
  const vectors = [];
  for (const [index,start] of starts.entries()) {
    update('Comparing voices', `Analyzing window ${index + 1} of ${starts.length}.`, index / starts.length);
    const wav = new ort.Tensor('float32', samples.slice(start,start + WINDOW), [1,WINDOW]);
    const output = await session.run({wav});
    vectors.push(output.emb.data.slice());
    output.emb.dispose();
    wav.dispose();
  }
  const projected = projectEmbeddings(gallery, vectors);
  const minScore = Number.isFinite(gallery.meta.threshold) ? gallery.meta.threshold : undefined;
  const galleryResult = decide(rankProjected(gallery, projected), {minScore});
  const result = chooseMatch(galleryResult, rankRemembered(remembered, projected),
    (a,b) => reciterKey(a) === reciterKey(b), Math.max(0.60, minScore ?? 0));
  return {...result, voiceReference: referenceFromProjections(projected)};
}
