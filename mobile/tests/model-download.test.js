import test from 'node:test';
import assert from 'node:assert/strict';
import {createModelDownloadProgress} from '../src/model-download.js';

test('cached model files do not show a download', () => {
  const updates = [];
  const progress = createModelDownloadProgress((...args) => updates.push(args));
  progress.complete(100_000);
  progress.complete(900_000);
  progress.complete(8_000_000);
  assert.deepEqual(updates, []);
});

test('reports measured bytes and only becomes determinate with a known overall total', () => {
  const updates = [];
  const progress = createModelDownloadProgress((...args) => updates.push(args));
  progress.report('gallery.json', 50_000, 100_000);
  assert.equal(updates.at(-1)[2], null);
  assert.match(updates.at(-1)[1], /File 1 of 3/);
  progress.complete(100_000);
  progress.report('gallery.bin', 500_000, 900_000);
  assert.equal(updates.at(-1)[2], null);
  assert.match(updates.at(-1)[1], /File 2 of 3/);
  progress.complete(900_000);
  progress.report('ecapa.onnx', 4_000_000, 8_000_000);
  assert.equal(updates.at(-1)[2], 5/9);
  assert.match(updates.at(-1)[1], /55% · 5.0 of 9.0 MB ready/);
  progress.report('ecapa.onnx', 8_000_000, 8_000_000);
  assert.equal(updates.at(-1)[2], 0.99);
  progress.complete(8_000_000);
  assert.equal(updates.at(-1)[2], 1);
  assert.match(updates.at(-1)[1], /100% · 9.0 of 9.0 MB/);
});

test('retry reuses completed files and unknown content lengths keep progress indeterminate', () => {
  const updates = [];
  const progress = createModelDownloadProgress((...args) => updates.push(args));
  progress.complete(100_000);
  progress.complete(900_000);
  progress.report('ecapa.onnx', 2_000_000, -1);
  assert.equal(updates.at(-1)[2], null);
  assert.match(updates.at(-1)[1], /File 3 of 3 · 3.0 MB received or cached/);
  const count = updates.length;
  progress.report('ecapa.onnx', 2_010_000, -1);
  assert.equal(updates.length, count);
  progress.complete(8_000_000);
  assert.equal(updates.at(-1)[2], 1);
});
