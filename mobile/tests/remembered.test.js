import test from 'node:test';
import assert from 'node:assert/strict';
import {REMEMBERED_KEY, readRemembered, rememberReciter, forgetReciter} from '../src/remembered.js';
import {rankRemembered, referenceFromProjections, chooseMatch, decide} from '../src/scoring.js';

function memoryStorage() {
  const values = new Map();
  return {getItem:k => values.get(k), setItem:(k,v) => values.set(k,v), removeItem:k => values.delete(k)};
}

test('recognizes an enrolled reciter from a similar, different reference vector', () => {
  const storage = memoryStorage();
  const reference = referenceFromProjections([[0.8, 0.6], [1, 0]]);
  assert.equal(rememberReciter(storage, 'Example reciter', reference), 'saved');
  const query = [[0.96, 0.28]];
  const original = decide([{name:'Weak library result', score:0.23}]);
  const found = chooseMatch(original, rankRemembered(readRemembered(storage), query), (a,b)=>a===b);
  assert.equal(found.accepted, true);
  assert.equal(found.first.name, 'Example reciter');
  assert.equal(found.first.remembered, true);
  assert.equal(forgetReciter(storage, 'Example reciter'), true);
  assert.equal(storage.getItem(REMEMBERED_KEY), undefined);
  assert.equal(chooseMatch(original, rankRemembered(readRemembered(storage), query), (a,b)=>a===b).accepted, false);
});

test('does not force weak or ambiguous matches or override a stronger gallery match', () => {
  const same = (a,b)=>a===b;
  const empty = decide([]);
  const strong = decide([{name:'Built in',score:0.91}]);
  assert.equal(chooseMatch(empty,[{name:'A',score:0.54}],same),empty);
  assert.equal(chooseMatch(empty,[{name:'A',score:0.9},{name:'B',score:0.87}],same),empty);
  assert.equal(chooseMatch(strong,[{name:'Different name',score:0.93}],same),strong);
  assert.deepEqual(rankRemembered([{name:'A',vectors:[[1,0,0]]}],[[1,0]]),[]);
});

test('stores bounded references per name, refuses bad vectors and handles blocked storage', () => {
  const storage = memoryStorage();
  assert.equal(rememberReciter(storage,'Reciter',[0,0]),'invalid');
  for (const [name,vector] of [['Reciter',[1,0]],['reciter',[0.8,0.6]],[' RECITER ',[0.6,0.8]],['Reciter',[0,1]]]) {
    assert.equal(rememberReciter(storage,name,vector),'saved');
  }
  assert.equal(readRemembered(storage).length,1);
  assert.equal(readRemembered(storage)[0].vectors.length,3);
  assert.equal(rememberReciter(undefined,'Reciter',[1,0]),'unavailable');
  assert.equal(forgetReciter(undefined,'Reciter'),false);
});
