import test from 'node:test';
import assert from 'node:assert/strict';
import {throwIfCancelled,waitForResource} from '../src/operation.js';
import * as native from '../src/remembered.js';
import * as web from '../../src/remembered.js';

test('cancellation releases a late microphone stream and prevents continuation', async () => {
  const controller = new AbortController();
  let resolve, released;
  const pending = new Promise(done => {resolve=done;});
  const resource = waitForResource(pending,controller.signal,value => {released=value;});
  controller.abort();
  await assert.rejects(resource,{name:'AbortError'});
  assert.throws(() => throwIfCancelled(controller.signal),{name:'AbortError'});
  resolve('stream');
  await pending;
  assert.equal(released,'stream');
});

for (const [platform,library] of [['browser',web],['native',native]]) {
  test(platform+' refuses stale deletion and retains other reciters', () => {
    const values=new Map();
    const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
    library.rememberReciter(storage,'A',[1,0]);
    library.rememberReciter(storage,'B',[0,1]);
    const snapshot=library.readRemembered(storage)[0].vectors;
    library.rememberReciter(storage,'A',[0.8,0.6]);
    assert.equal(library.forgetReciter(storage,'A',snapshot),false);
    const updated=library.readRemembered(storage);
    assert.equal(updated.length,2);
    assert.equal(library.forgetReciter(storage,'A',updated[0].vectors),true);
    assert.deepEqual(library.readRemembered(storage).map(entry=>entry.name),['B']);
  });
}
