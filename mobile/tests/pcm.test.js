import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mono,resample} from '../src/pcm.js';

test('mixes stereo and respects the clip limit',()=>{
  const channels=[[1,0,.5],[-1,.5,.5]];
  assert.deepEqual([...mono({length:3,numberOfChannels:2,getChannelData:i=>channels[i]},2)],[0,.25]);
});
test('decimates 48 kHz and suppresses alternating high-frequency content',()=>{
  assert.deepEqual([...resample(new Float32Array([1,-1,0,.6,.6,.6]),48000,16000)], [0,Math.fround(.6)]);
});
test('keeps a six-second clip eligible after downsampling',()=>{
  const samples=resample(new Float32Array(6*48000).fill(.25),48000,16000);
  assert.equal(samples.length,96000);
  assert.equal(samples[95999],.25);
});
