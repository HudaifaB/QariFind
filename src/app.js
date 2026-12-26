import './style.css';
import {saveMatchFeedback} from './feedback.js';
import {REMEMBERED_KEY, readRemembered, rememberReciter, forgetReciter} from './remembered.js';
import {decode, identify} from './model.js';

const $ = id => document.getElementById(id);
const record = $('record'), file = $('file'), progress = $('progress'), results = $('results');
let recorder, stream, interval, endTimer, mode = 'idle', currentOutcome, currentVerdict;
const feedback = $('match-feedback');
const feedbackStatus = $('feedback-status');
const correctionForm = $('reciter-correction');
const actualReciter = $('actual-reciter');
const rememberButton = $('remember-reciter');
const rememberedList = $('remembered-list');
function localStorageHandle() {
  try { return window.localStorage; }
  catch { return undefined; }
}

function renderRemembered() {
  const entries = readRemembered(localStorageHandle());
  $('remembered-count').textContent = `(${entries.length})`;
  $('remembered-empty').hidden = entries.length > 0;
  rememberedList.replaceChildren();
  for (const {name, vectors} of entries) {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.dir = 'auto';
    label.textContent = `${name} (${vectors.length} ${vectors.length === 1 ? 'sample' : 'samples'})`;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Forget';
    button.setAttribute('aria-label', `Forget ${name}`);
    button.addEventListener('click', () => {
      const removed = forgetReciter(localStorageHandle(), name);
      if (removed) {
        renderRemembered();
        $('remembered-reciters').querySelector('summary').focus();
      }
      $('remembered-status').textContent = removed
        ? `Removed ${name} from this browser’s remembered reciters.`
        : 'Could not remove this reciter. Browser storage may be unavailable.';
    });
    item.append(label, button);
    rememberedList.append(item);
  }
}
const voteButtons = {
  correct: $('feedback-correct'),
  incorrect: $('feedback-incorrect')
};

function renderCorrection() {
  const editable = currentVerdict === 'incorrect' || currentVerdict === 'no-match';
  const hasSample = Boolean(currentOutcome?.voiceReference || rememberButton.disabled);
  const supplemental = currentVerdict === 'correct' && hasSample;
  correctionForm.hidden = !editable && !supplemental;
  $('correction-name').hidden = !editable;
  actualReciter.disabled = !editable;
  $('save-name').disabled = !editable;
  $('enrollment').hidden = !hasSample;
  rememberButton.textContent = rememberButton.disabled ? 'Sample saved'
    : supplemental ? 'Save another sample' : 'Remember this reciter';
}

function resetFeedback(outcome) {
  currentOutcome = outcome ? {
    matchId: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    reciterId: outcome.match?.id ?? null,
    reciterName: outcome.match?.name ?? null,
    voiceReference: outcome.voiceReference ?? null
  } : null;
  const hasMatch = Boolean(outcome?.match);
  currentVerdict = currentOutcome && !hasMatch ? 'no-match' : null;
  feedback.hidden = !currentOutcome;
  $('feedback-question').hidden = !hasMatch;
  $('feedback-actions').hidden = !hasMatch;
  actualReciter.value = '';
  rememberButton.disabled = false;
  renderCorrection();
  feedbackStatus.textContent = '';
  for (const button of Object.values(voteButtons)) button.setAttribute('aria-pressed', 'false');
}

function persistFeedback(verdict, name) {
  let saved = false;
  try { saved = saveMatchFeedback(window.localStorage, currentOutcome, verdict, name); }
  catch { /* Access to localStorage can itself be blocked. */ }
  return saved;
}

for (const [verdict, button] of Object.entries(voteButtons)) {
  button.addEventListener('click', () => {
    if (!currentOutcome || results.hidden || $('feedback-actions').hidden || currentVerdict === verdict) return;
    if (!persistFeedback(verdict)) {
      feedbackStatus.textContent = 'Could not save feedback. Browser storage may be unavailable.';
      return;
    }
    currentVerdict = verdict;
    actualReciter.value = '';
    renderCorrection();
    for (const [choice, option] of Object.entries(voteButtons)) {
      option.setAttribute('aria-pressed', String(choice === verdict));
    }
    feedbackStatus.textContent = 'Feedback saved on this device.';
  });
}

correctionForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!currentOutcome || results.hidden || correctionForm.hidden) return;
  const name = currentVerdict === 'correct' ? currentOutcome.reciterName : actualReciter.value.trim();
  if (!name) {
    feedbackStatus.textContent = 'Enter the reciter’s name first.';
    actualReciter.focus();
    return;
  }
  if (event.submitter === rememberButton) {
    const voiceReference = currentOutcome.voiceReference;
    if (!voiceReference) return;
    const status = rememberReciter(localStorageHandle(), name, voiceReference);
    if (status === 'saved') {
      currentOutcome.voiceReference = null;
      rememberButton.disabled = true;
      renderRemembered();
      renderCorrection();
    }
    feedbackStatus.textContent = status === 'saved'
      ? 'Reciter remembered. Future searches in this browser will check this voiceprint.'
      : status === 'full'
        ? 'Your local library is full. Forget a reciter before adding another.'
        : 'Could not save a voiceprint. Check browser storage and try again.';
    return;
  }
  feedbackStatus.textContent = persistFeedback(currentVerdict, name)
    ? 'Reciter name saved on this device.'
    : 'Could not save the name. Browser storage may be unavailable.';
});

function state(message, detail, fraction) {
  $('status').textContent = message;
  $('detail').textContent = detail;
  progress.hidden = fraction === undefined;
  if (fraction === null) progress.removeAttribute('value');
  else if (typeof fraction === 'number') progress.value = fraction;
}
function active(next) {
  mode = next;
  record.disabled = next === 'busy';
  file.disabled = next !== 'idle';
  record.setAttribute('aria-label', next === 'recording' ? 'Stop listening' : 'Start listening');
  record.setAttribute('aria-pressed', String(next === 'recording'));
}
function cleanCapture() {
  clearTimeout(endTimer);
  clearInterval(interval);
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  recorder = null;
}
function showResult(label, title, note, arabic = '', outcome = null) {
  resetFeedback(outcome);
  $('result-label').textContent = label;
  $('result-title').textContent = title;
  $('result-ar').textContent = arabic;
  $('result-ar').hidden = !arabic;
  $('result-note').textContent = note;
  results.hidden = false;
  results.focus();
}
async function analyze(blob) {
  results.hidden = true;
  resetFeedback();
  active('busy');
  state('Reading the clip', 'Preparing the audio without uploading it.');
  try {
    const result = await identify(await decode(blob), state, readRemembered(localStorageHandle()));
    if (result.accepted) {
      showResult(result.first.remembered ? 'REMEMBERED MATCH' : 'BEST MATCH', result.first.name,
        result.first.remembered
          ? 'This resembles a voiceprint you saved in this browser. It’s an estimate, not a verified identification.'
          : 'This matches a voice in the reference library. It’s an estimate, not a verified identification.',
        result.first.arabic, {match:result.first, voiceReference:result.voiceReference});
    } else {
      showResult('TRY ANOTHER CLIP','No confident match',result.reason || 'The voice may not be in the library, or the clip may be noisy. Try a clearer passage.', '', {voiceReference:result.voiceReference});
    }
    state('Ready to listen again', 'Play another clip or choose one below.');
  } catch (error) {
    console.error('Analysis failed', error);
    state('Couldn’t complete the search', 'Try another clip or check your connection.');
    showResult('SEARCH INTERRUPTED','Couldn’t analyze the clip', error instanceof Error ? error.message : 'Try again in a current browser.');
  } finally {
    active('idle');
  }
}

async function listen() {
  const seconds = 12;
  results.hidden = true;
  resetFeedback();
  active('busy');
  state('Checking microphone', 'Allow microphone access to start listening.');
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Microphone access requires HTTPS or localhost in a current browser.');
    stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,autoGainControl:false,noiseSuppression:false}});
    recorder = new MediaRecorder(stream);
    const current = recorder;
    const pieces = [];
    current.ondataavailable = event => { if (event.data.size) pieces.push(event.data); };
    current.onerror = () => {
      current.onstop = null;
      cleanCapture(); active('idle');
      state('Recording interrupted','Try the microphone again or choose an audio clip.');
    };
    current.onstop = () => {
      cleanCapture();
      if (pieces.length) void analyze(new Blob(pieces, {type:current.mimeType || pieces[0].type}));
      else {active('idle'); state('No audio captured','Try again or choose an audio clip.');}
    };
    current.start();
    active('recording');
    const started = performance.now();
    const tick = () => {
      const elapsed = (performance.now() - started) / 1000;
      state('Listening…', `${Math.max(0,Math.ceil(seconds - elapsed))}s remaining. Tap again to stop early.`,Math.min(1,elapsed / seconds));
    };
    tick();
    interval = setInterval(tick, 500);
    endTimer = setTimeout(stop, seconds * 1000);
  } catch (error) {
    cleanCapture();
    active('idle');
    state('Microphone unavailable', error.name === 'NotAllowedError' ? 'Allow microphone access in your browser or choose an audio clip.' : `${error.message} You can still choose an audio clip.`);
  }
}
function stop() {
  if (recorder?.state !== 'recording') return;
  clearTimeout(endTimer);
  clearInterval(interval);
  active('busy');
  state('Finishing the recording', 'Getting it ready to analyze.');
  recorder.stop();
}
record.addEventListener('click', () => {
  if (mode === 'recording') stop();
  else if (mode === 'idle') void listen();
});
file.addEventListener('change', () => {
  const clip = file.files[0];
  file.value = '';
  if (clip && mode === 'idle') void analyze(clip);
});
window.addEventListener('pagehide', () => {
  if (recorder) recorder.onstop = null;
  cleanCapture();
  resetFeedback();
  results.hidden = true;
});
window.addEventListener('storage', event => {
  if (event.key === REMEMBERED_KEY || event.key === null) renderRemembered();
});
renderRemembered();
active('idle');
