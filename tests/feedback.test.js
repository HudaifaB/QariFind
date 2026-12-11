import test from 'node:test';
import assert from 'node:assert/strict';
import {FEEDBACK_KEY, saveMatchFeedback} from '../src/feedback.js';

const memoryStorage = () => {
  const entries = new Map();
  return {getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value)};
};
const match = {matchId: 'first', reciterId: 'ref-a', reciterName: 'Reciter A', audio: 'do not store'};

test('saves feedback without audio and replaces a changed vote', () => {
  const storage = memoryStorage();
  assert.equal(saveMatchFeedback(storage, match, 'correct'), true);
  assert.equal(JSON.parse(storage.getItem(FEEDBACK_KEY))[0].verdict, 'correct');
  assert.equal(saveMatchFeedback(storage, match, 'incorrect'), true);
  const [rating, ...other] = JSON.parse(storage.getItem(FEEDBACK_KEY));
  assert.equal(rating.verdict, 'incorrect');
  assert.equal(rating.reciterName, 'Reciter A');
  assert.equal(rating.audio, undefined);
  assert.equal(other.length, 0);
});

test('keeps separate matches and caps local history', () => {
  const storage = memoryStorage();
  for (let i = 0; i < 251; i++) {
    assert.equal(saveMatchFeedback(storage, {...match, matchId: String(i)}, 'correct'), true);
  }
  const ratings = JSON.parse(storage.getItem(FEEDBACK_KEY));
  assert.equal(ratings.length, 250);
  assert.equal(ratings[0].matchId, '1');
  assert.equal(ratings.at(-1).matchId, '250');
});

test('reports unavailable storage and recovers from malformed saved data', () => {
  const storage = memoryStorage();
  storage.setItem(FEEDBACK_KEY, 'bad json');
  assert.equal(saveMatchFeedback(storage, match, 'unknown'), false);
  assert.equal(saveMatchFeedback(storage, match, 'correct'), true);
  assert.equal(saveMatchFeedback(undefined, match, 'correct'), false);
});
