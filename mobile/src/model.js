import {Directory, File, Paths} from 'expo-file-system';
import * as ort from 'onnxruntime-react-native';
import {WINDOW, selectWindows, parseGallery, projectEmbeddings, referenceFromProjections, rankProjected, rankRemembered, chooseMatch, decide} from './scoring.js';
import {reciterKey} from './remembered.js';

const ROOT = 'https://huggingface.co/KhadijaYahya/quraa-models/resolve/2a252388866d813acb7cc73e73f945caf62946d3';
const cache = new Directory(Paths.cache, 'qarifind-model-2a25238');

async function asset(name) {
  const file = new File(cache,name);
  if (file.exists && file.size) return file;
  const partial = new File(cache,name+'.part');
  try {
    await File.downloadFileAsync(ROOT+'/'+name,partial,{idempotent:true});
    if (!partial.size) throw new Error('Empty model file.');
    partial.move(file);
    return file;
  } catch {
    throw new Error('Could not download the voice model. Check your connection and try again.');
  } finally {
    const leftover = new File(cache,name+'.part');
    if (leftover.exists) leftover.delete();
  }
}
let loaded;
function load(update) {
  loaded ??= (async () => {
    cache.create({idempotent:true,intermediates:true});
    if (![new File(cache,'ecapa.onnx'),new File(cache,'gallery.json'),new File(cache,'gallery.bin')].every(f => f.exists && f.size)) {
      update('Downloading the voice model','First time only. About 85 MB; Wi-Fi is best.');
    }
    const metadata = await asset('gallery.json'), binary = await asset('gallery.bin'), model = await asset('ecapa.onnx');
    update('Preparing the voice model','The comparison runs entirely on your phone.');
    try {
      const gallery = parseGallery(JSON.parse(await metadata.text()),await binary.arrayBuffer());
      const session = await ort.InferenceSession.create(model.uri);
      return {gallery,session};
    } catch {
      for (const file of [metadata,binary,model]) {
        try {file.delete();} catch {}
      }
      throw new Error('Could not open the voice model. Try again to download a fresh copy.');
    }
  })().catch(e => {loaded = undefined; throw e;});
  return loaded;
}

export async function identify(samples,update,remembered=[]) {
  if (samples.length < WINDOW) return {reason:'Try at least six seconds of recitation.'};
  const starts = selectWindows(samples);
  if (!starts.length) return {reason:'That was too quiet. Try moving closer to the speaker.'};
  const {gallery,session} = await load(update);
  const vectors = [];
  for (const [i,start] of starts.entries()) {
    update('Comparing voices',`Sample ${i+1} of ${starts.length}`);
    const wav = new ort.Tensor('float32',samples.slice(start,start+WINDOW),[1,WINDOW]);
    try {
      const output = await session.run({wav});
      try {vectors.push(output.emb.data.slice());}
      finally {for (const tensor of Object.values(output)) tensor.dispose();}
    } finally {wav.dispose();}
  }
  const projected = projectEmbeddings(gallery,vectors);
  const floor = Number.isFinite(gallery.meta.threshold) ? gallery.meta.threshold : undefined;
  const base = decide(rankProjected(gallery,projected),{minScore:floor});
  const match = chooseMatch(base,rankRemembered(remembered,projected),(a,b) => reciterKey(a) === reciterKey(b),Math.max(.60,floor ?? 0));
  return {...match,voiceReference:referenceFromProjections(projected)};
}
