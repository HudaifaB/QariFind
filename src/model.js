import {throwIfCancelled,waitForResource} from '../mobile/src/operation.js';
import {RATE,EXCERPT_SECONDS} from '../mobile/src/audio-limits.js';
import {ModelSetupError} from '../mobile/src/model-download.js';
import {cachedModelFilesAvailable} from './model-cache.js';
import {prepareAudioClip} from './audio-clip.js';
import {WINDOW,selectWindows} from './scoring.js';

let runtimePromise,prepared=false;
const base=location.href;

export async function modelFilesAvailable() {
  return prepared || cachedModelFilesAvailable(base);
}

function workerRuntime() {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./recognition-worker.js',import.meta.url),{type:'module'});
    let request,sequence=0,started=false;
    worker.addEventListener('error',()=>{
      worker.terminate();
      const error=new Error('Recognition engine could not continue. Please try again.');
      if (!started) reject(error);
      else {
        runtimePromise=undefined;prepared=false;
        request?.fail(error);
      }
    });
    worker.addEventListener('message',({data})=>{
      if (data.type==='ready') {
        started=true;
        resolve({call(method,update,signal,samples,remembered,starts){
          throwIfCancelled(signal);
          if (request) throw new Error('Recognition is already in progress.');
          return new Promise((resolveCall,rejectCall)=>{
            const id=++sequence;
            const cancel=()=>worker.postMessage({id,type:'cancel'});
            const finish=()=>{
              signal?.removeEventListener('abort',cancel);
              request=undefined;
            };
            request={id,update,complete(value){finish();resolveCall(value);},fail(error){finish();rejectCall(error);}};
            signal?.addEventListener('abort',cancel,{once:true});
            try {
              worker.postMessage({id,method,base,samples,remembered,starts},samples?[samples.buffer]:[]);
              if (signal?.aborted) cancel();
            } catch(error) {request.fail(error);}
          });
        }});
        return;
      }
      if (data.id!==request?.id) return;
      if (data.type==='progress') request.update(...data.args);
      else if (data.type==='result') request.complete(data.value);
      else if (data.type==='error') {
        const error=data.name==='ModelSetupError'?new ModelSetupError(data.message):new Error(data.message);
        error.name=data.name;
        request.fail(error);
      }
    });
  });
}

function runtime() {
  // The main-thread fallback keeps older browsers and environments where
  // worker creation is blocked functional, without loading ORT at startup.
  runtimePromise ??= workerRuntime().catch(async()=>{
    const module=await import('./recognition.js');
    return {call:(method,update,signal,samples,remembered,starts)=>method==='prepare'
      ? module.prepareModel(update,signal,base)
      : module.identify(samples,update,remembered,signal,base,starts)};
  }).catch(error=>{runtimePromise=undefined;throw error;});
  return runtimePromise;
}

async function recognitionCall(method,update,signal,samples,remembered,starts) {
  throwIfCancelled(signal);
  const loading=runtime();
  const engine=signal?await waitForResource(loading,signal,()=>{}):await loading;
  throwIfCancelled(signal);
  const result=await engine.call(method,update,signal,samples,remembered,starts);
  throwIfCancelled(signal);
  if (method==='prepare' || !result?.reason) prepared=true;
  return result;
}

export function prepareModel(update=()=>{},signal) {
  return recognitionCall('prepare',update,signal);
}

export async function identify(samples,update=()=>{},remembered=[],signal) {
  throwIfCancelled(signal);
  if (samples.length<WINDOW) return {reason:'Try a clip with at least 6 seconds of clear recitation.'};
  const starts=selectWindows(samples);
  if (!starts.length) return {reason:'The clip was too quiet. Try a clearer recording closer to the speaker.'};
  return recognitionCall('identify',update,signal,samples,remembered,starts);
}

export async function decode(blob,signal,options) {
  const clip=await prepareAudioClip(blob,signal,options);
  throwIfCancelled(signal);
  const Ctx=window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error('This browser doesn’t support audio decoding.');
  const ctx=new Ctx({sampleRate:RATE});
  try {
    let decoded;
    try {decoded=await ctx.decodeAudioData(await clip.arrayBuffer());}
    catch {throw new Error('This browser couldn’t read the audio file. Try an MP3 or WAV clip.');}
    throwIfCancelled(signal);
    if (decoded.sampleRate!==RATE) throw new Error('Try a current version of Safari, Chrome, or Firefox.');
    const samples=new Float32Array(Math.min(decoded.length,RATE*EXCERPT_SECONDS));
    for (let c=0;c<decoded.numberOfChannels;c++) {
      const channel=decoded.getChannelData(c);
      for (let i=0;i<samples.length;i++) samples[i]+=channel[i]/decoded.numberOfChannels;
    }
    return samples;
  } finally {await ctx.close().catch(()=>{});}
}
