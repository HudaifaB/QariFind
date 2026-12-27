import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';

test('every bundled portrait has matching attribution and a native asset entry', () => {
  const root=new URL('../assets/reciters/',import.meta.url);
  const credits=JSON.parse(readFileSync(new URL('credits.json',root),'utf8'));
  const images=readdirSync(root).filter(name=>name.endsWith('.jpg')).sort();
  assert.deepEqual(Object.values(credits).map(credit=>credit.file).sort(),images);
  const native=readFileSync(new URL('../src/portraits.js',import.meta.url),'utf8');
  for (const [id,credit] of Object.entries(credits)) {
    assert.ok(credit.author && credit.license && credit.source.startsWith('https://') && credit.licenseUrl.startsWith('https://'));
    assert.ok(native.includes(id+":require('../assets/reciters/"+credit.file+"')"));
  }
});
