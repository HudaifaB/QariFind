import test from 'node:test';
import assert from 'node:assert/strict';
import {WINDOW, selectWindows, parseGallery, rank, decide} from '../src/scoring.js';

function sampleGallery() {
  const dim = 192, proj_k = 2, n = 3;
  const bytes = new Float32Array(dim + dim * proj_k + n * proj_k);
  bytes.set([1,0,0,1], dim);
  bytes.set([1,0,0.8,0.6,0,1], dim + dim * proj_k);
  const metadata = {dim,proj_k,n,people:['a','b'],person_index:[0,0,1],names:['أ','ب'],names_en:['A','B']};
  return {metadata,bytes};
}
const vector = (x,y) => Float32Array.from({length:192},(_,i) => [x,y][i] ?? 0);

test('small, short and silent clips return no windows', () => {
  assert.deepEqual(selectWindows(new Float32Array(WINDOW - 1).fill(0.5)), []);
  assert.deepEqual(selectWindows(new Float32Array(WINDOW)), []);
  assert.deepEqual(selectWindows(new Float32Array(WINDOW).fill(0.0001)), []);
  assert.deepEqual(selectWindows(new Float32Array(WINDOW).fill(0.1)), [0]);
});
test('ranks people rather than treating different recording sets as separate candidates', () => {
  const {metadata,bytes} = sampleGallery();
  const predictions = rank(parseGallery(metadata,bytes.buffer),[vector(0,3),vector(0,2)]);
  assert.equal(predictions[0].name,'B');
  assert.equal(predictions[0].score,1);
  assert.equal(predictions.length,2);
  assert.equal(decide(predictions).accepted,true);
});
test('rejects weak or close matches', () => {
  assert.equal(decide([{score:.34},{score:.12}]).accepted,false);
  assert.equal(decide([{score:.62},{score:.61}]).accepted,false);
  assert.equal(decide([{score:.60},{score:.48}]).accepted,true);
  assert.equal(decide([]).accepted,false);
});
test('fails explicitly on malformed model metadata or embeddings', () => {
  const {metadata,bytes} = sampleGallery();
  assert.throws(() => parseGallery({...metadata,person_index:[0,3,1]},bytes.buffer), /incompatible/);
  assert.throws(() => parseGallery(metadata,new ArrayBuffer(4)), /incompatible/);
  assert.throws(() => rank(parseGallery(metadata,bytes.buffer), [vector(0,0)]),/invalid/);
});
