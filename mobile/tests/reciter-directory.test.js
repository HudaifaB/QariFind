import test from 'node:test';
import assert from 'node:assert/strict';
import {referenceDirectory, similarReciters} from '../src/reciter-directory.js';
import * as native from '../src/remembered.js';
import * as web from '../../src/remembered.js';
import {rankRemembered as nativeRank, chooseMatch as nativeChoose} from '../src/scoring.js';
import {rankRemembered as webRank, chooseMatch as webChoose} from '../../src/scoring.js';

const references = referenceDirectory({
  people:['ea_alafasy','another'],names_en:['Mishary Rashid Alafasy','Maher Al Meaqli'],
  names:['مشاري راشد العفاسي','ماهر المعيقلي']
});

test('similar names suggest canonical reference identities in both scripts', () => {
  for (const name of ['Mishary Rashid','Mishary Rashid Alafasi','مشاري راشد','مِشَارِي راشِد']) {
    const [choice] = similarReciters(name,references);
    assert.equal(choice.referenceId,'ea_alafasy');
    assert.equal(choice.name,'Mishary Rashid Alafasy');
  }
  assert.deepEqual(similarReciters('Unrelated name',references),[]);
  assert.deepEqual(similarReciters('',references),[]);
});

test('existing local and reference names are offered separately', () => {
  const candidates=similarReciters('Mishary Rashid',references,[{name:'Mishary Rashid',vectors:[[1,0]]}]);
  assert.deepEqual(candidates.map(c=>c.key),['local:mishary rashid','reference:ea_alafasy']);
  const linked=similarReciters('Mishary Rashid',references,[{name:'Mishary Rashid Alafasy',referenceId:'ea_alafasy',vectors:[[1,0]]}]);
  assert.equal(linked.length,1);
  assert.equal(linked[0].source,'Reference library · remembered');
});

for (const [label,library,rank,choose] of [['web',web,webRank,webChoose],['native',native,nativeRank,nativeChoose]]) {
  test(label+' links samples by reference identity and preserves independent local samples', () => {
    const values=new Map();
    const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
    const name=references[0].name;
    assert.equal(library.rememberReciter(storage,name,[1,0],'ea_alafasy'),'saved');
    assert.equal(library.rememberReciter(storage,name,[.8,.6],'ea_alafasy'),'saved');
    assert.equal(library.rememberReciter(storage,name,[0,1]),'saved');
    assert.equal(library.rememberReciter(storage,'Different name',[1,0]),'conflict');
    const entries=library.readRemembered(storage);
    assert.equal(entries.length,2);
    assert.equal(entries[0].vectors.length,2);
    const ranked=rank(entries,[[1,0]],references);
    assert.equal(ranked[0].id,'ea_alafasy');
    assert.equal(ranked[0].arabic,references[0].arabic);
    assert.equal(ranked[0].remembered,true);
    assert.equal(choose({accepted:false},ranked,()=>false).first.id,'ea_alafasy');
    assert.equal(ranked[1].id,'local:'+name);
    assert.equal(library.forgetReciter(storage,name,entries[0].vectors,'ea_alafasy'),true);
    assert.deepEqual(library.readRemembered(storage),[{name,vectors:[[0,1]]}]);
  });
}
