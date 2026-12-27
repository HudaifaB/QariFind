import {MODEL_FILES} from '../mobile/src/model-download.js';
const MODEL_ROOT = (import.meta.env.VITE_MODEL_ROOT || 'https://huggingface.co/KhadijaYahya/quraa-models/resolve/2a252388866d813acb7cc73e73f945caf62946d3').replace(/\/$/, '');
const CACHE = 'qarifind-model-v1';

export const modelUrl = (name,base) => new URL(MODEL_ROOT+'/'+name,base);
export async function openModelCache() {
  try {return await globalThis.caches?.open(CACHE) ?? null;}
  catch {return null;}
}
export async function cachedModelFilesAvailable(base) {
  const cache=await openModelCache();
  if (!cache) return false;
  try {
    const keys=new Set((await cache.keys()).map(request=>request.url));
    return MODEL_FILES.every(name=>keys.has(modelUrl(name,base).href));
  } catch {return false;}
}
