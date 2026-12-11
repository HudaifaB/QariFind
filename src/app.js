import './style.css';
import {saveMatchFeedback} from './feedback.js';
import {decode, identify} from './model.js';

const $ = id => document.getElementById(id);
const record = $('record'), file = $('file'), progress = $('progress'), results = $('results');
let recorder, stream, interval, endTimer, mode = 'idle', currentMatch;
const feedback = $('match-feedback');
const feedbackStatus = $('feedback-status');
const voteButtons = {
  correct: $('feedback-correct'),
  incorrect: $('feedback-incorrect')
};

function resetFeedback(match) {
  currentMatch = match ? {
    matchId: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    reciterId: match.id,
    reciterName: match.name
  } : null;
  feedback.hidden = !currentMatch;
  feedbackStatus.textContent = '';
  for (const button of Object.values(voteButtons)) button.setAttribute('aria-pressed', 'false');
}

for (const [verdict, button] of Object.entries(voteButtons)) {
  button.addEventListener('click', () => {
    if (!currentMatch || results.hidden) return;
    let saved = false;
    try { saved = saveMatchFeedback(window.localStorage, currentMatch, verdict); }
    catch { /* The browser can block access to localStorage itself. */ }
    if (saved) {
      for (const [choice, option] of Object.entries(voteButtons)) {
        option.setAttribute('aria-pressed', String(choice === verdict));
      }
    }
    feedbackStatus.textContent = saved
      ? 'Saved on this device. You can change your answer.'
      : 'Could not save feedback. Browser storage may be unavailable.';
  });
}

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
function showResult(label, title, note, arabic = '', match = null) {
  resetFeedback(match);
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
    const result = await identify(await decode(blob), state);
    if (result.accepted) {
      showResult('BEST MATCH',result.first.name,'This matches a voice in the reference library. It’s an estimate, not a verified identification.',result.first.arabic,result.first);
    } else {
      showResult('TRY ANOTHER CLIP','No confident match',result.reason || 'The voice may not be in the library, or the clip may be noisy. Try a clearer passage.');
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
});
active('idle');
