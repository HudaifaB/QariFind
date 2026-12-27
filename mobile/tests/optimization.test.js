import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareAudioClip,waveExcerpt} from '../../src/audio-clip.js';
import {readModelResponse} from '../../src/model-assets.js';
import {MAX_FILE_SECONDS,EXCERPT_SECONDS,RATE} from '../src/audio-limits.js';
import * as native from '../src/scoring.js';
import * as web from '../../src/scoring.js';

function wave(seconds,channels=2,rate=RATE) {
  const frames=seconds*rate, bytes=frames*channels*2;
  const header=new Uint8Array(44);
  const v=new DataView(header.buffer);
  const put=(s,o)=>header.set(Array.from(s,c=>c.charCodeAt(0)),o);
  put('RIFF',0);v.setUint32(4,36+bytes,true);put('WAVE',8);put('fmt ',12);
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);
  v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);
  put('data',36);v.setUint32(40,bytes,true);
  return new Blob([header,new Uint8Array(bytes)],{type:'audio/wav'});
}

test('PCM WAV decoding input is trimmed to 27 seconds plus resampling context',async()=>{
  const original=wave(120);
  const clip=await waveExcerpt(original);
  assert.equal(clip.size,44+(EXCERPT_SECONDS+1)*RATE*2*2);
  assert.equal(original.size,44+120*RATE*2*2);
  const bytes=new DataView(await clip.slice(0,44).arrayBuffer());
  assert.equal(bytes.getUint32(4,true),clip.size-8);
  assert.equal(bytes.getUint32(40,true),clip.size-44);
  assert.equal(await waveExcerpt(wave(6)) instanceof Blob,true);
});

test('unknown compressed duration and over-limit files fail before audio decode',async()=>{
  const blob=new Blob([new Uint8Array(8)],{type:'audio/mpeg'});
  await assert.rejects(prepareAudioClip(blob,undefined,{duration:async()=>MAX_FILE_SECONDS+1}),/5 minutes/);
  await assert.rejects(prepareAudioClip(blob,undefined,{duration:async()=>Infinity}),/determine/);
  const permitted=await prepareAudioClip(blob,undefined,{duration:async()=>60});
  assert.equal(permitted,blob);
  assert.equal(await prepareAudioClip(blob,undefined,{recorded:true,duration:async()=>{throw new Error('not expected');}}),blob);
});

test('model download fills known-length buffers and handles unknown and compressed lengths',async()=>{
  const report=[];
  const stream=()=>new ReadableStream({start(c){c.enqueue(new Uint8Array([1,2]));c.enqueue(new Uint8Array([3,4]));c.close();}});
  const read=async headers=>new Uint8Array(await readModelResponse(new Response(stream(),{headers}),(...v)=>report.push(v)));
  assert.deepEqual([...await read({'Content-Length':'4','Content-Encoding':'identity'})],[1,2,3,4]);
  assert.deepEqual([...await read({})],[1,2,3,4]);
  assert.deepEqual([...await read({'Content-Length':'2'})],[1,2,3,4]);
  assert.equal(report.at(-1)[1],0);
  await assert.rejects(read({'Content-Length':'5','Content-Encoding':'identity'}),/incomplete/);
});

test('model response abort cancels a partially received stream',async()=>{
  const controller=new AbortController();
  let cancelled=false;const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array([1,2]));},cancel(){cancelled=true;}});
  await assert.rejects(readModelResponse(new Response(stream),received=>{if(received)controller.abort();},controller.signal),{name:'AbortError'});
  assert.equal(cancelled,true);
});

test('projection implementation preserves ascending-dimension accumulation and native/browser parity',()=>{
  const dim=192,k=64,n=2;
  const floats=new Float32Array(dim+dim*k+n*k);
  for(let i=0;i<floats.length;i++) floats[i]=Math.sin(i*0.35)*0.02;
  const meta={dim,proj_k:k,n,people:['A','B'],person_index:[0,1],names:['A','B'],names_en:['A','B']};
  const gallery=web.parseGallery(meta,floats.buffer);
  const input=Float32Array.from({length:dim},(_,i)=>Math.cos(i*0.25));
  const unit=input.map(value=>value/Math.hypot(...input));
  const old=new Float64Array(k);
  for(let j=0;j<k;j++)for(let d=0;d<dim;d++)old[j]+=(unit[d]-gallery.center[d])*gallery.projection[d*k+j];
  const norm=Math.hypot(...old);
  const expected=old.map(value=>value/norm);
  assert.deepEqual(web.projectEmbeddings(gallery,[input])[0],expected);
  assert.deepEqual(native.projectEmbeddings(gallery,[input])[0],expected);
});
