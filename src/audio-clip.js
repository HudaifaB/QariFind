import {EXCERPT_SECONDS,checkDuration,checkFileSize} from '../mobile/src/audio-limits.js';
import {throwIfCancelled} from '../mobile/src/operation.js';

const ascii = (bytes,offset,length) => String.fromCharCode(...bytes.subarray(offset,offset+length));
const read = async (blob,offset,length) => new Uint8Array(await blob.slice(offset,offset+length).arrayBuffer());
const view = bytes => new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);

// Preserve a full second of filter context beyond the excerpt for the
// browser's resampler. Standard PCM WAV needs no full-file decoding.
export async function waveExcerpt(blob,signal) {
  const header = await read(blob,0,12);
  if (header.length !== 12 || ascii(header,0,4) !== 'RIFF' || ascii(header,8,4) !== 'WAVE') return null;
  const end = Math.min(blob.size,view(header).getUint32(4,true)+8);
  let format;
  for (let offset=12,count=0; offset+8<=end && count<128; count++) {
    throwIfCancelled(signal);
    const chunk = await read(blob,offset,8);
    if (chunk.length !== 8) return null;
    const name=ascii(chunk,0,4),size=view(chunk).getUint32(4,true),start=offset+8;
    if (size>end-start) return null;
    if (name==='fmt ' && size>=16 && size<=256) format=await read(blob,start,size);
    if (name==='data' && format) {
      const fmt=view(format);
      const tag=fmt.getUint16(0,true),channels=fmt.getUint16(2,true),rate=fmt.getUint32(4,true);
      const alignment=fmt.getUint16(12,true),bits=fmt.getUint16(14,true);
      const pcm=tag===1 || (tag===65534 && format.length>=40 && fmt.getUint32(24,true)===1);
      if (!pcm || !rate || !channels || !alignment || alignment!==channels*bits/8) return null;
      if (channels>8 || rate>192000) throw new Error('Choose an audio clip with up to 8 channels and a sample rate of 192 kHz or less.');
      const frames=Math.floor(size/alignment);
      checkDuration(frames/rate);
      const bytes=Math.min(frames,Math.ceil(rate*(EXCERPT_SECONDS+1)))*alignment;
      if (bytes===size) return blob;
      const fmtPad=format.length%2, dataPad=bytes%2;
      const prefix=new Uint8Array(12+8+format.length+fmtPad+8);
      const out=view(prefix);
      const put=(value,offset)=>prefix.set(Array.from(value,char=>char.charCodeAt(0)),offset);
      put('RIFF',0);out.setUint32(4,prefix.length+bytes+dataPad-8,true);put('WAVE',8);
      put('fmt ',12);out.setUint32(16,format.length,true);prefix.set(format,20);
      const dataOffset=20+format.length+fmtPad;
      put('data',dataOffset);out.setUint32(dataOffset+4,bytes,true);
      return new Blob([prefix,blob.slice(start,start+bytes),new Uint8Array(dataPad)],{type:'audio/wav'});
    }
    offset=start+size+size%2;
  }
  return null;
}

// The compressed-file fallback uses metadata only, never starts playback.
// Reject unknown lengths instead of handing an unbounded file to Web Audio.
export function readAudioDuration(blob,signal) {
  throwIfCancelled(signal);
  return new Promise((resolve,reject)=>{
    const media = document.createElement('audio');
    const url=URL.createObjectURL(blob);
    let timer,finished=false;
    function finish(error,duration) {
      if (finished) return;
      finished=true;
      clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      media.onloadedmetadata=media.ondurationchange=media.onerror=null;
      media.removeAttribute('src');
      media.load();
      URL.revokeObjectURL(url);
      if (error) reject(error); else resolve(duration);
    }
    function abort() {
      try {throwIfCancelled(signal);} catch(error) {finish(error);}
    }
    function ready() {
      if (Number.isFinite(media.duration) && media.duration>0) finish(null,media.duration);
    }
    media.preload='metadata';
    media.onloadedmetadata=media.ondurationchange=ready;
    media.onerror=()=>finish(new Error('Could not determine the audio length. Try an MP3 or WAV clip.'));
    signal?.addEventListener('abort',abort,{once:true});
    if (signal?.aborted) {abort();return;}
    timer=setTimeout(()=>finish(new Error('Could not determine the audio length. Try an MP3 or WAV clip.')),10000);
    media.src=url;
  });
}

export async function prepareAudioClip(blob,signal,{recorded=false,duration=readAudioDuration}={}) {
  throwIfCancelled(signal);
  checkFileSize(blob.size);
  // MediaRecorder captures are app-controlled, and some WebM recordings have
  // no container duration. Uploaded files always go through preflight.
  if (recorded) return blob;
  const wav=await waveExcerpt(blob,signal);
  if (wav) return wav;
  checkDuration(await duration(blob,signal));
  throwIfCancelled(signal);
  return blob;
}
