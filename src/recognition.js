import {referenceDirectory} from '../mobile/src/reciter-directory.js';
import {throwIfCancelled} from '../mobile/src/operation.js';
import {modelUrl,openModelCache} from './model-cache.js';
import {readModelResponse} from './model-assets.js';
import * as ort from 'onnxruntime-web/wasm';
import mjs from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import wasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import {WINDOW, selectWindows, parseGallery, projectEmbeddings, referenceFromProjections, rankProjected, rankRemembered, chooseMatch, decide} from './scoring.js';
import {reciterKey} from './remembered.js';
import {MODEL_FILES, ModelSetupError, createModelDownloadProgress} from '../mobile/src/model-download.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = {mjs, wasm};

let loaded;

async function asset(name, cache, progress, signal, base) {
  throwIfCancelled(signal);
  const url = modelUrl(name,base);
  const entry = await cache?.match(url).catch(() => null);
  if (entry) {
    try {
      const bytes = await entry.arrayBuffer();
      if (bytes.byteLength) {
        progress.complete(bytes.byteLength);
        return bytes;
      }
    } catch { /* Try downloading a fresh copy if a cached response is unreadable. */ }
    await cache?.delete(url).catch(() => {});
  }
  progress.report(name);
  const response = await fetch(url, {credentials:'omit', referrerPolicy:'no-referrer', signal});
  if (!response.ok) throw new Error('Model download failed.');
  const result=await readModelResponse(response,(received,total)=>progress.report(name,received,total),signal);
  throwIfCancelled(signal);
  if (!result.byteLength) throw new Error('Model file was empty.');
  await cache?.put(url, new Response(result,{headers:{'Content-Length':String(result.byteLength)}})).catch(() => {});
  progress.complete(result.byteLength);
  return result;
}

export async function prepareModel(update = () => {}, signal, base=location.href) {
  throwIfCancelled(signal);
  loaded ??= (async () => {
    update('Checking voice model', 'Checking for model files saved in this browser.', null, 'prepare');
    const cache = await openModelCache();
    const progress = createModelDownloadProgress(update);
    const files = {};
    try {
      for (const name of MODEL_FILES) files[name] = await asset(name, cache, progress, signal, base);
    } catch (error) {
      throwIfCancelled(signal);
      throw new ModelSetupError('Could not download the voice model. Check your internet connection and try again.', {cause:error});
    }
    throwIfCancelled(signal);
    update('Preparing voice model', 'Initializing recognition on this device.', null, 'prepare');
    try {
      const gallery = parseGallery(JSON.parse(new TextDecoder().decode(files['gallery.json'])), files['gallery.bin']);
      delete files['gallery.json'];
      delete files['gallery.bin'];
      const session = await ort.InferenceSession.create(files['ecapa.onnx'], {executionProviders:['wasm']});
      delete files['ecapa.onnx'];
      return {gallery,session};
    } catch (error) {
      throwIfCancelled(signal);
      // An incompatible or damaged cached model must not trap users in a retry loop.
      if (cache) await Promise.all(MODEL_FILES.map(name => cache.delete(modelUrl(name,base)).catch(() => {})));
      throw new ModelSetupError('Could not prepare the voice model. Try downloading it again in a current browser.', {cause:error});
    }
  })().catch(error => { loaded = undefined; throw error; });
  const model = await loaded;
  throwIfCancelled(signal);
  return model;
}

export async function identify(samples, update, remembered = [], signal, base=location.href, selectedStarts) {
  throwIfCancelled(signal);
  if (samples.length < WINDOW) return {reason:'Try a clip with at least 6 seconds of clear recitation.'};
  const starts = selectedStarts ?? selectWindows(samples);
  if (!starts.length) return {reason:'The clip was too quiet. Try a clearer recording closer to the speaker.'};
  const {gallery,session} = await prepareModel(update,signal,base);
  const vectors = [];
  const input = new Float32Array(WINDOW);
  for (const [index,start] of starts.entries()) {
    throwIfCancelled(signal);
    update('Comparing voices', `Analyzing sample ${index + 1} of ${starts.length}.`, index / starts.length, 'compare');
    input.set(samples.subarray(start,start + WINDOW));
    const wav = new ort.Tensor('float32', input, [1,WINDOW]);
    try {
      const output = await session.run({wav});
      try { vectors.push(output.emb.data.slice()); }
      finally { for (const tensor of Object.values(output)) tensor.dispose(); }
    } finally { wav.dispose(); }
    // Let a cancellation message run before starting the next sample.
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  throwIfCancelled(signal);
  const references = referenceDirectory(gallery.meta);
  const projected = projectEmbeddings(gallery, vectors);
  const minScore = Number.isFinite(gallery.meta.threshold) ? gallery.meta.threshold : undefined;
  const galleryResult = decide(rankProjected(gallery, projected), {minScore});
  const result = chooseMatch(galleryResult, rankRemembered(remembered, projected, references),
    (a,b) => reciterKey(a) === reciterKey(b), Math.max(0.60, minScore ?? 0));
  return {...result, references, voiceReference: referenceFromProjections(projected)};
}
