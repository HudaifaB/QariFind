import test from 'node:test';
import assert from 'node:assert/strict';
import {nameLanguage} from '../src/name-language.js';

test('Arabic-only reciter names receive Arabic speech language', () => {
  assert.equal(nameLanguage('عبد الرحمن السديس'), 'ar');
  assert.equal(nameLanguage('مِشَارِي العَفَاسِي'), 'ar');
  assert.equal(nameLanguage('Mishary Alafasy'), undefined);
  assert.equal(nameLanguage('Mishary العفاسي'), undefined);
  assert.equal(nameLanguage('١٢٣'), undefined);
  assert.equal(nameLanguage(''), undefined);
});
