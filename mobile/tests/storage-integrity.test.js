import test from 'node:test';
import assert from 'node:assert/strict';
import * as native from '../src/remembered.js';
import * as web from '../../src/remembered.js';
import {createFileStorage} from '../src/file-storage.js';
import {createAccessibilityDelivery} from '../src/accessibility-delivery.js';

function memoryStorage() {
  const values = new Map();
  return {getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
}

for (const [platform,library] of [['browser',web],['native',native]]) {
  test(platform+' preserves malformed and partially invalid libraries',()=>{
    const storage=memoryStorage();
    for (const raw of ['{interrupted','null','{}','',JSON.stringify([{name:'Valid',vectors:[[1,0]]},{name:'Invalid',vectors:[[0,0]]}])]) {
      storage.setItem(library.REMEMBERED_KEY,raw);
      assert.equal(library.inspectRemembered(storage).status,'corrupt');
      assert.deepEqual(library.readRemembered(storage),[]);
      assert.equal(library.rememberReciter(storage,'New',[0,1]),'corrupt');
      assert.equal(library.forgetReciter(storage,'Valid'),false);
      assert.equal(storage.getItem(library.REMEMBERED_KEY),raw);
    }
  });
  test(platform+' treats exact duplicate enrollment as a no-op and rejects conflicting names',()=>{
    const storage=memoryStorage();
    assert.equal(library.rememberReciter(storage,'Reciter A',[1,0]),'saved');
    const initial=storage.getItem(library.REMEMBERED_KEY);
    assert.equal(library.rememberReciter(storage,' reciter a ',[1,0]),'duplicate');
    assert.equal(library.rememberReciter(storage,'Reciter B',[1,0]),'conflict');
    assert.equal(storage.getItem(library.REMEMBERED_KEY),initial);
    assert.equal(library.rememberReciter(storage,'Reciter A',[0.8,0.6]),'saved');
    assert.equal(library.readRemembered(storage)[0].vectors.length,2);
  });
  test(platform+' distinguishes missing, unavailable and restored storage',()=>{
    const storage=memoryStorage();
    assert.equal(library.inspectRemembered(storage).status,'ready');
    assert.equal(library.inspectRemembered({getItem(){throw new Error('read failure');}}).status,'unavailable');
    assert.equal(library.rememberReciter(storage,'Reciter',[1,0]),'saved');
    const original=storage.getItem(library.REMEMBERED_KEY);
    storage.setItem(library.REMEMBERED_KEY,'corrupt');
    assert.equal(library.rememberReciter(storage,'Another',[0,1]),'corrupt');
    storage.setItem(library.REMEMBERED_KEY,original);
    assert.equal(library.rememberReciter(storage,'Another',[0,1]),'saved');
    assert.equal(library.readRemembered(storage).length,2);
  });
}

function fakeFiles() {
  const files=new Map();
  let failOn=null;
  function openFile(name) {
    let path=name;
    return {
      get exists(){return files.has(path);},
      textSync(){if(!files.has(path))throw new Error('missing');return files.get(path);},
      create(){if(files.has(path))throw new Error('exists');files.set(path,'');},
      write(value){if(failOn==='write'){files.set(path,value.slice(0,3));throw new Error('interrupted write');}files.set(path,value);},
      delete(){if(failOn==='cleanup'&&path.endsWith('.previous'))throw new Error('cleanup failed');files.delete(path);},
      move(destination){
        const to=destination.path;
        if(failOn===path)throw new Error('interrupted move');
        if(files.has(to))throw new Error('exists');
        files.set(to,files.get(path));files.delete(path);path=to;
      },
      get path(){return path;}
    };
  }
  return {files,openFile,fail(value){failOn=value;}};
}

test('native staged writes recover the original before committing, then allow retry',()=>{
  const mock=fakeFiles(),storage=createFileStorage(mock.openFile);
  storage.setItem('library','[1]');
  mock.fail('write');
  assert.throws(()=>storage.setItem('library','[2,3]'));
  mock.fail(null);
  assert.equal(storage.getItem('library'),'[1]');
  mock.fail('library.json.pending');
  assert.throws(()=>storage.setItem('library','[2,3]'));
  assert.equal(mock.files.get('library.json.previous'),'[1]');
  mock.fail(null);
  const recovered=createFileStorage(mock.openFile);
  assert.equal(recovered.getItem('library'),'[1]');
  recovered.setItem('library','[2,3]');
  assert.equal(recovered.getItem('library'),'[2,3]');
  assert.deepEqual([...mock.files.keys()],['library.json']);
});

test('native recovery keeps committed data after interrupted backup cleanup and deletion does not resurrect it',()=>{
  const mock=fakeFiles(),storage=createFileStorage(mock.openFile);
  storage.setItem('library','[1]');
  mock.fail('cleanup');
  assert.throws(()=>storage.setItem('library','[2]'));
  mock.fail(null);
  const recovered=createFileStorage(mock.openFile);
  assert.equal(recovered.getItem('library'),'[2]');
  recovered.removeItem('library');
  assert.equal(recovered.getItem('library'),null);
  assert.equal(mock.files.size,0);
});

test('ambiguous or unreadable native recovery retains every version',()=>{
  const mock=fakeFiles();
  mock.files.set('library.json','{partial');
  mock.files.set('library.json.pending','[2]');
  mock.files.set('library.json.previous','[1]');
  const storage=createFileStorage(mock.openFile);
  const before=[...mock.files];
  assert.throws(()=>storage.getItem('library'));
  assert.deepEqual([...mock.files],before);
});

test('native accessibility defers restored-result focus until active and delivers it once',async()=>{
  let active=false;
  const events=[];
  const delivery=createAccessibilityDelivery({isEnabled:async()=>true,isActive:()=>active,focus:node=>{events.push(['focus',node]);return true;},announce:message=>events.push(['announcement',message])});
  const request=delivery.request('Search cancelled. Previous result restored.','notice');
  assert.equal(await delivery.deliver(request,()=>null),false);
  active=true;
  assert.equal(await delivery.deliver(request,target=>target),true);
  assert.equal(await delivery.deliver(request,target=>target),false);
  assert.deepEqual(events,[['focus','notice']]);
});

test('native accessibility supersedes stale work and announces fallback or explicit status once',async()=>{
  let resolveEnabled;
  const events=[];
  const delivery=createAccessibilityDelivery({isEnabled:()=>new Promise(resolve=>{resolveEnabled=resolve;}),isActive:()=>true,focus:node=>{events.push(['focus',node]);return true;},announce:message=>events.push(['announcement',message])});
  const stale=delivery.request('Comparing voices','work');
  const work=delivery.deliver(stale,target=>target);
  const outcome=delivery.request('Search cancelled.','notice');
  resolveEnabled(true);
  assert.equal(await work,false);
  const result=delivery.deliver(outcome,()=>null);
  resolveEnabled(true);
  assert.equal(await result,true);
  const cancel=delivery.request('Removal cancelled.','forget',true);
  const confirmation=delivery.deliver(cancel,target=>target);
  resolveEnabled(true);
  await confirmation;
  assert.deepEqual(events,[['announcement','Search cancelled.'],['focus','forget'],['announcement','Removal cancelled.']]);
  delivery.clear();
  assert.equal(await delivery.deliver(cancel,target=>target),false);
});
