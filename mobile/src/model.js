import {referenceDirectory} from './reciter-directory.js';
import {throwIfCancelled} from './operation.js';
import {Directory, File, Paths} from 'expo-file-system';
import {createDownloadResumable} from 'expo-file-system/legacy';
import {WINDOW, selectWindows, parseGallery, projectEmbeddings, referenceFromProjections, rankProjected, rankRemembered, chooseMatch, decide} from './scoring.js';
import {reciterKey} from './remembered.js';
import {MODEL_FILES, ModelSetupError, createModelDownloadProgress} from './model-download.js';

const ROOT = 'https://huggingface.co/KhadijaYahya/quraa-models/resolve/2a252388866d813acb7cc73e73f945caf62946d3';
const cache = new Directory(Paths.cache, 'qarifind-model-2a25238');

let loaded, prepared = false;

export function modelFilesAvailable() {
  if (prepared) return true;
  try {
    return MODEL_FILES.every(name => {
      const file = new File(cache,name);
      return file.exists && file.size > 0;
    });
  } catch { return false; }
}

async function asset(name, progress, signal) {
  throwIfCancelled(signal);
  const file = new File(cache,name);
  if (file.exists && file.size) {
    progress.complete(file.size);
    return file;
  }
  const partial = new File(cache,name+'.part');
  let cancelDownload, cancellation;
  try {
    if (partial.exists) partial.delete();
    progress.report(name);
    const task = createDownloadResumable(ROOT+'/'+name,partial.uri,{},({totalBytesWritten,totalBytesExpectedToWrite}) => {
      progress.report(name,totalBytesWritten,totalBytesExpectedToWrite);
    });
    cancelDownload = () => { cancellation = task.cancelAsync().catch(() => {}); };
    signal?.addEventListener('abort',cancelDownload,{once:true});
    throwIfCancelled(signal);
    const response = await task.downloadAsync();
    throwIfCancelled(signal);
    const bytes = partial.size;
    if (!response || response.status < 200 || response.status >= 300 || !bytes) throw new Error('Model download failed.');
    if (file.exists) file.delete();
    partial.move(file);
    progress.complete(bytes);
    return file;
  } finally {
    if (cancelDownload) signal?.removeEventListener('abort',cancelDownload);
    await cancellation;
    const leftover = new File(cache,name+'.part');
    try { if (leftover.exists) leftover.delete(); } catch { /* A retry removes the temporary file first. */ }
  }
}
export async function prepareModel(update = () => {}, signal) {
  throwIfCancelled(signal);
  loaded ??= (async () => {
    update('Checking voice model','Checking for model files saved on this phone.',null,'prepare');
    const progress = createModelDownloadProgress(update);
    const files = {};
    try {
      cache.create({idempotent:true,intermediates:true});
      for (const name of MODEL_FILES) files[name] = await asset(name,progress,signal);
    } catch (error) {
      throwIfCancelled(signal);
      throw new ModelSetupError('Could not download the voice model. Check your internet connection and available storage, then try again.', {cause:error});
    }
    throwIfCancelled(signal);
    update('Preparing voice model','Initializing recognition on this phone.',null,'prepare');
    try {
      const gallery = parseGallery(JSON.parse(await files['gallery.json'].text()),await files['gallery.bin'].arrayBuffer());
      const ort=await import('onnxruntime-react-native');
      throwIfCancelled(signal);
      const session = await ort.InferenceSession.create(files['ecapa.onnx'].uri);
      prepared = true;
      return {gallery,session,Tensor:ort.Tensor};
    } catch (error) {
      throwIfCancelled(signal);
      for (const file of Object.values(files)) {
        try {file.delete();} catch {}
      }
      throw new ModelSetupError('Could not prepare the voice model. Try downloading it again.', {cause:error});
    }
  })().catch(e => {loaded = undefined; prepared = false; throw e;});
  const model = await loaded;
  throwIfCancelled(signal);
  return model;
}

export async function identify(samples,update,remembered=[],signal) {
  throwIfCancelled(signal);
  if (samples.length < WINDOW) return {reason:'Try a clip with at least 6 seconds of clear recitation.'};
  const starts = selectWindows(samples);
  if (!starts.length) return {reason:'That was too quiet. Try moving closer to the speaker.'};
  const {gallery,session,Tensor} = await prepareModel(update,signal);
  const vectors = [];
  // Native ORT reads the backing ArrayBuffer from byte zero. Reuse an
  // offset-zero WINDOW buffer instead of allocating a slice each run.
  const input = new Float32Array(WINDOW);
  for (const [i,start] of starts.entries()) {
    throwIfCancelled(signal);
    update('Comparing voices',`Analyzing sample ${i+1} of ${starts.length}.`,i/starts.length,'compare');
    input.set(samples.subarray(start,start+WINDOW));
    const wav = new Tensor('float32',input,[1,WINDOW]);
    try {
      const output = await session.run({wav});
      try {vectors.push(output.emb.data.slice());}
      finally {for (const tensor of Object.values(output)) tensor.dispose();}
    } finally {wav.dispose();}
  }
  throwIfCancelled(signal);
  const references = referenceDirectory(gallery.meta);
  const projected = projectEmbeddings(gallery,vectors);
  const floor = Number.isFinite(gallery.meta.threshold) ? gallery.meta.threshold : undefined;
  const base = decide(rankProjected(gallery,projected),{minScore:floor});
  const match = chooseMatch(base,rankRemembered(remembered,projected,references),(a,b) => reciterKey(a) === reciterKey(b),Math.max(.60,floor ?? 0));
  return {...match,references,voiceReference:referenceFromProjections(projected)};
}
