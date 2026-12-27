import {similarReciters,referenceInitials} from '../mobile/src/reciter-directory.js';
import {nameLanguage} from '../mobile/src/name-language.js';
import './style.css';
import {throwIfCancelled,waitForResource} from '../mobile/src/operation.js';
import {saveMatchFeedback} from './feedback.js';
import {REMEMBERED_KEY, inspectRemembered, readRemembered, rememberReciter, forgetReciter, rememberedStorageMessage, rememberedKey} from './remembered.js';
import {decode, identify, modelFilesAvailable, prepareModel} from './model.js';
import {ModelSetupError} from '../mobile/src/model-download.js';

const $ = id => document.getElementById(id);
const record = $('record'), file = $('file'), progress = $('progress'), results = $('results');
// Start the same portrait bundle for every search, before the reciter is known.
let portraitAssets,portraitLoading;
function preloadPortraits() {
  portraitLoading ??= import('./portraits.js').then(module=>module.loadPortraits()).then(assets=>portraitAssets=assets)
    .catch(()=>{portraitLoading=undefined;return null;});
  return portraitLoading;
}
let operation, mode = 'idle', currentOutcome, currentVerdict;
let setupState = 'checking', setupIssue = '';
const setupPanel = $('model-setup');
const downloadModelButton = $('download-model');
const listeningPanel = document.querySelector('.listen');
const main = document.querySelector('main');
const feedback = $('match-feedback');
const feedbackStatus = $('feedback-status');
const correctionForm = $('reciter-correction');
const actualReciter = $('actual-reciter');
const rememberButton = $('remember-reciter');
const enrollmentNote = $('enrollment-note');
const enrollmentDescription = enrollmentNote.textContent;
const rememberedList = $('remembered-list');
function localStorageHandle() {
  try { return window.localStorage; }
  catch { return undefined; }
}

function renderRemembered() {
  const {status,entries} = inspectRemembered(localStorageHandle());
  const issue = rememberedStorageMessage(status);
  $('remembered-storage-issue').hidden = !issue;
  if ($('remembered-storage-issue').textContent !== issue) $('remembered-storage-issue').textContent = issue;
  $('remembered-count').textContent = issue ? '· Check storage' : `(${entries.length})`;
  $('remembered-empty').hidden = entries.length > 0 || status !== 'ready';
  rememberedList.replaceChildren();
  for (const entry of entries) {
    const {name,vectors,referenceId} = entry;
    const item = document.createElement('li');
    item.dataset.reciterKey = rememberedKey(entry);
    const label = document.createElement('span');
    label.className = 'remembered-entry';
    const reciterName = document.createElement('bdi');
    reciterName.className = 'remembered-name';
    reciterName.dir = 'auto';
    reciterName.textContent = name;
    reciterName.lang = nameLanguage(name) ?? document.documentElement.lang;
    const sampleCount = document.createElement('span');
    sampleCount.className = 'remembered-samples';
    sampleCount.textContent = `${vectors.length} ${vectors.length === 1 ? 'sample' : 'samples'}`;
    label.append(reciterName, sampleCount);
    if (referenceId) sampleCount.textContent += ' · Reference library';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Forget';
    button.setAttribute('aria-label', `Forget ${name} and remove their saved voiceprints`);
    button.disabled = mode !== 'idle' || status !== 'ready';
    button.addEventListener('click', () => {
      $('remembered-status').textContent = '';
      renderRemembered();
      const row = [...rememberedList.children].find(row => row.dataset.reciterKey === rememberedKey(entry));
      if (!row || row.querySelector('button').disabled) return;
      const confirmation = document.createElement('div');
      confirmation.className = 'forget-confirmation';
      confirmation.setAttribute('role','group');
      confirmation.setAttribute('aria-label',`Confirm removal for ${name}`);
      const prompt = document.createElement('p');
      const confirmedName = document.createElement('bdi');
      confirmedName.dir = 'auto';
      confirmedName.textContent = name;
      confirmedName.lang = nameLanguage(name) ?? document.documentElement.lang;
      prompt.append('Remove all saved voiceprints for ',confirmedName,'? This cannot be undone.');
      const cancel = document.createElement('button');
      cancel.textContent = 'Cancel';
      cancel.onclick = () => { confirmation.remove(); row.querySelector('button').focus(); };
      const remove = document.createElement('button');
      remove.textContent = 'Remove voiceprints';
      remove.onclick = () => {
        if (mode !== 'idle') return;
        const removed = forgetReciter(localStorageHandle(), name, vectors, referenceId);
        renderRemembered();
        $('remembered-reciters').querySelector('summary').focus();
        $('remembered-status').textContent = removed
          ? `Removed all saved voiceprints for ${name} from this browser.`
          : 'Could not remove these voiceprints. They may have changed. Choose Forget again.';
      };
      confirmation.append(prompt,cancel,remove);
      row.append(confirmation);
      cancel.focus();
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
  const savedName = currentOutcome?.savedName;
  const hasSample = Boolean(currentOutcome?.voiceReference || savedName);
  const supplemental = currentVerdict === 'correct' && hasSample;
  correctionForm.hidden = !editable && !supplemental;
  $('correction-name').hidden = !editable || !hasSample;
  actualReciter.disabled = !editable || !hasSample || Boolean(savedName);
  $('enrollment').hidden = !hasSample;
  $('enrollment-unavailable').hidden = !editable || hasSample;
  if (savedName) {
    const savedReciter = document.createElement('bdi');
    savedReciter.dir = 'auto';
    savedReciter.textContent = savedName;
    savedReciter.lang = nameLanguage(savedName) ?? document.documentElement.lang;
    enrollmentNote.replaceChildren('This search’s voiceprint was saved for ',savedReciter,'. Start another search to save a different sample.');
  } else {
    enrollmentNote.textContent = supplemental
      ? 'Adds another voiceprint for future searches in this browser. The 3 newest samples are kept for each reciter.'
      : enrollmentDescription;
  }
  rememberButton.disabled = Boolean(savedName);
  rememberButton.textContent = savedName ? 'Sample saved'
    : supplemental ? 'Save another sample' : 'Remember this reciter';
  renderSuggestions();
}

function resetFeedback(outcome) {
  currentOutcome = outcome ? {
    matchId: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    reciterId: outcome.match?.id ?? null,
    reciterName: outcome.match?.name ?? null,
    voiceReference: outcome.voiceReference ?? null,
    match: outcome.match ?? null,
    references: outcome.references ?? [],
    savedName: null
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
    const feedbackSaved = persistFeedback(verdict);
    currentVerdict = verdict;
    actualReciter.value = '';
    renderCorrection();
    for (const [choice, option] of Object.entries(voteButtons)) {
      option.setAttribute('aria-pressed', String(choice === verdict));
    }
    feedbackStatus.textContent = feedbackSaved ? 'Feedback saved in this browser.' : 'Could not save feedback. You can still try to remember this reciter.';
  });
}

const suggestionList = $('suggestion-list');
let nameSuggestions = [];

function renderSuggestions() {
  const editable = currentVerdict === 'incorrect' || currentVerdict === 'no-match';
  nameSuggestions = editable && currentOutcome?.voiceReference
    ? similarReciters(actualReciter.value.trim(), currentOutcome.references, readRemembered(localStorageHandle())) : [];
  $('reciter-suggestions').hidden = !nameSuggestions.length;
  rememberButton.classList.toggle('different-reciter',Boolean(nameSuggestions.length));
  suggestionList.replaceChildren();
  for (const candidate of nameSuggestions) {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = 'reciter-suggestion';
    const name = document.createElement('bdi');
    name.textContent = candidate.name;
    name.lang = nameLanguage(candidate.name) ?? document.documentElement.lang;
    const detail = document.createElement('span');
    detail.textContent = candidate.source;
    choice.append(name);
    if (candidate.arabic && candidate.arabic !== candidate.name) {
      const arabic = document.createElement('bdi');
      arabic.textContent = candidate.arabic;
      arabic.lang = 'ar';
      choice.append(arabic);
    }
    choice.append(detail);
    choice.setAttribute('aria-label','Save voiceprint for ' + candidate.name + ', ' + candidate.source);
    choice.onclick = () => saveRemembered(candidate);
    suggestionList.append(choice);
  }
  if (editable && currentOutcome?.voiceReference) {
    rememberButton.textContent = nameSuggestions.length ? 'Remember as a different reciter' : 'Remember this reciter';
  }
}

actualReciter.addEventListener('input', renderSuggestions);

function saveRemembered({name,referenceId}) {
  if (!currentOutcome?.voiceReference || results.hidden || correctionForm.hidden) return;
  const status = rememberReciter(localStorageHandle(), name, currentOutcome.voiceReference, referenceId);
  if (status === 'saved' || status === 'duplicate') {
    currentOutcome.voiceReference = null;
    currentOutcome.savedName = name;
    actualReciter.value = name;
    renderRemembered();
    renderCorrection();
  }
  feedbackStatus.textContent = status === 'saved'
    ? 'Voiceprint saved for ' + name + '. Future searches in this browser will compare against it.'
    : status === 'duplicate'
      ? 'This voiceprint is already saved for this reciter.'
      : status === 'conflict'
        ? 'This exact voiceprint is already saved under a different reciter. Check your remembered reciters before saving again.'
        : status === 'full'
          ? 'Your local library is full. Forget a reciter before adding another.'
          : rememberedStorageMessage(status) || 'Could not save a voiceprint. Check the name and try again.';
  if (status === 'saved' || status === 'duplicate') {
    feedbackStatus.tabIndex = -1;
    feedbackStatus.focus();
  }
  if (status === 'corrupt' || status === 'unavailable') renderRemembered();
}

correctionForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!currentOutcome?.voiceReference || results.hidden || correctionForm.hidden) return;
  if (currentVerdict === 'correct') {
    const match = currentOutcome.match;
    const reference = currentOutcome.references.find(reciter => reciter.id === match.id);
    saveRemembered({name:match.name, referenceId:reference?.id});
    return;
  }
  const name = actualReciter.value.trim();
  if (!name) {
    feedbackStatus.textContent = 'Enter the reciter’s name first.';
    actualReciter.focus();
    return;
  }
  if (nameSuggestions.some(candidate => !candidate.referenceId && candidate.key === rememberedKey({name}))) {
    feedbackStatus.textContent = 'Choose the existing remembered reciter, or enter a different name to keep the samples separate.';
    suggestionList.querySelector('button')?.focus();
    return;
  }
  saveRemembered({name});
});

function renderModelSetup() {
  setupPanel.hidden = mode !== 'idle' || !['needed','ready','error'].includes(setupState);
  $('model-setup-title').textContent = setupState === 'ready' ? 'Voice model ready'
    : setupState === 'error' ? 'Voice model setup interrupted' : 'Prepare the voice model';
  $('model-setup-note').textContent = setupState === 'ready' ? 'You can listen or choose an audio clip now.'
    : setupState === 'error' ? setupIssue : 'About 85 MB. Download over Wi-Fi now, or start a search and download before comparing voices. Saved model files are reused while cached.';
  downloadModelButton.hidden = setupState === 'ready';
  downloadModelButton.textContent = setupState === 'error' ? 'Retry download' : 'Download model';
}

function state(message, detail, fraction, phase) {
  const modelWork = ['download','prepare','compare','reading'].includes(phase);
  listeningPanel.classList.toggle('model-work',modelWork);
  main.classList.toggle('work-view',modelWork);
  const downloading = phase === 'download';
  const visibleDetail = downloading ? 'These files enable voice recognition on this device.' : detail;
  if ($('status').textContent !== message) $('status').textContent = message;
  if ($('detail').textContent !== visibleDetail) $('detail').textContent = visibleDetail;
  $('download-progress').hidden = !downloading;
  $('download-progress').textContent = downloading ? detail : '';
  progress.hidden = fraction === undefined;
  progress.setAttribute('aria-label', downloading ? 'Model download progress' : phase === 'prepare' ? 'Model preparation progress' : 'Analysis progress');
  if (downloading) progress.setAttribute('aria-describedby','download-progress');
  else progress.removeAttribute('aria-describedby');
  if (fraction === null) progress.removeAttribute('value');
  else if (typeof fraction === 'number') progress.value = fraction;
  if (operation?.needsInitialFocus) {
    operation.needsInitialFocus = false;
    $('status').focus();
  }
}
function active(next) {
  mode = next;
  record.disabled = next === 'busy';
  file.disabled = next !== 'idle';
  record.setAttribute('aria-label', next === 'recording' ? 'Stop listening' : 'Start listening');
  record.setAttribute('aria-pressed', String(next === 'recording'));
  renderModelSetup();
  $('cancel-operation').hidden = next === 'idle';
  $('cancel-operation').disabled = Boolean(operation?.controller.signal.aborted);
  $('cancel-operation').textContent = operation?.kind === 'download' ? 'Cancel download' : 'Cancel search';
}
function showListening(restoreFocus = true) {
  const hadResult = !results.hidden;
  results.hidden = true;
  document.querySelector('main').classList.remove('result-view');
  document.querySelector('.opening').hidden = false;
  document.querySelector('.listen').hidden = false;
  if (hadResult && restoreFocus) {
    $('status').tabIndex = -1;
    $('status').focus();
  }
}
function renderPortrait(match) {
  const slot = $('portrait-slot');
  const outcome = currentOutcome;
  slot.replaceChildren();
  slot.hidden = true;
  $('portrait-credit').hidden = true;
  if (!match?.id || match.id.startsWith('local:')) return;
  const fallback = document.createElement('span');
  fallback.className = 'portrait-fallback';
  fallback.textContent = referenceInitials(match.name);
  fallback.setAttribute('aria-hidden','true');
  slot.append(fallback);
  slot.hidden = false;
  const paint = assets => {
    if (currentOutcome !== outcome || !assets) return;
    const {credits,files} = assets;
    const credit = Object.hasOwn(credits, match.id) ? credits[match.id] : null;
    if (!credit) return;
    const url = files[`../mobile/assets/reciters/${credit.file}`];
    if (!url) return;
    const portrait = document.createElement('img');
    portrait.className = 'reciter-portrait';
    portrait.width = 160;
    portrait.height = 160;
    portrait.alt = `Portrait of ${match.name}`;
    portrait.addEventListener('error', () => {
      if (slot.contains(portrait)) {
        slot.replaceChildren(fallback);
        $('portrait-credit').hidden = true;
      }
    });
    portrait.src = url;
    slot.replaceChildren(portrait);
    slot.hidden = false;
    $('portrait-credit').hidden = false;
    $('portrait-author').textContent = credit.author;
    $('portrait-author').lang = nameLanguage(credit.author) ?? '';
    $('portrait-source').href = credit.source;
    $('portrait-license-name').textContent = credit.license;
    $('portrait-license').href = credit.licenseUrl;
  };
  if (portraitAssets) paint(portraitAssets);
  else void preloadPortraits().then(paint);
}
function showResult(label, title, note, arabic = '', outcome = null) {
  resetFeedback(outcome);
  $('result-label').textContent = label;
  $('result-title').textContent = title;
  $('result-title').lang = nameLanguage(title) ?? document.documentElement.lang;
  const distinctArabic = arabic?.trim() && arabic.trim().normalize('NFC') !== title.trim().normalize('NFC');
  $('result-ar').textContent = distinctArabic ? arabic : '';
  $('result-ar').hidden = !distinctArabic;
  $('result-note').textContent = note;
  renderPortrait(outcome?.match);
  $('copy-name').hidden = !outcome?.match;
  $('copy-status').textContent = '';
  $('listen-again').classList.toggle('result-primary', !outcome?.match);
  revealResult();
}
function revealResult() {
  document.querySelector('.opening').hidden = true;
  document.querySelector('.listen').hidden = true;
  document.querySelector('main').classList.add('result-view');
  results.hidden = false;
  results.focus();
}
async function copyReciterName() {
  const outcome = currentOutcome;
  const name = outcome?.reciterName;
  if (!name) return;
  try {
    await navigator.clipboard.writeText(name);
    if (currentOutcome === outcome && !results.hidden) $('copy-status').textContent = 'Name copied.';
  } catch {
    if (currentOutcome !== outcome || results.hidden) return;
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents($('result-title'));
    selection?.removeAllRanges();
    selection?.addRange(range);
    $('copy-status').textContent = 'Name selected. Use your device’s copy command.';
  }
}
$('copy-name').addEventListener('click', copyReciterName);
$('listen-again').addEventListener('click', () => { if (mode === 'idle') void listen(); });
$('result-file').addEventListener('click', () => { if (mode === 'idle') file.click(); });
function setupInterrupted(error) {
  setupState = 'error';
  setupIssue = error instanceof ModelSetupError ? error.message : 'Could not prepare the voice model. Please try again.';
  state('Tap to listen','Retry the model download first, or begin another search.');
}
function begin(kind) {
  if (operation) return null;
  const task = {kind, controller:new AbortController(), needsInitialFocus:true, hadResult:Boolean(currentOutcome && !results.hidden)};
  operation = task;
  $('operation-notice').hidden = true;
  $('retry-model').hidden = true;
  showListening(false);
  active('busy');
  renderRemembered();
  return task;
}
function notice(task, message, retry = false) {
  state('Ready to listen','Play a clear, solo recitation near your microphone.');
  if (task.hadResult) revealResult();
  $('operation-message').textContent = message + (task.hadResult ? ' Previous result restored.' : '');
  $('operation-notice').hidden = false;
  $('retry-model').hidden = !retry || !task.hadResult;
}
function finish(task) {
  if (operation !== task) return;
  operation = null;
  active('idle');
  renderRemembered();
  if (results.hidden) {
    if (setupState === 'error') downloadModelButton.focus();
    else record.focus();
  }
}
function cancelOperation() {
  if (!operation || operation.controller.signal.aborted) return;
  operation.controller.abort();
  state('Cancelling…','Finishing the current step and releasing resources.',null,'prepare');
  if (document.activeElement === $('cancel-operation')) $('status').focus();
  $('cancel-operation').disabled = true;
}
$('cancel-operation').onclick = cancelOperation;
function updateFor(task) {
  return (...args) => {
    if (operation === task && !task.controller.signal.aborted) state(...args);
  };
}
async function downloadModel() {
  const task = begin('download');
  if (!task) return;
  const signal = task.controller.signal;
  try {
    state('Checking voice model','Preparing recognition on this device.',null,'prepare');
    await prepareModel(updateFor(task),signal);
    throwIfCancelled(signal);
    setupState = 'ready';
    if (task.hadResult) notice(task,'Voice model ready.');
    else state('Ready to listen','Play a clear, solo recitation near your microphone.');
  } catch(error) {
    if (signal.aborted) {
      setupState = await modelFilesAvailable() ? 'cached' : 'needed';
      notice(task,'Download cancelled. Completed model files can be reused.',setupState === 'needed');
    } else {
      setupInterrupted(error);
      notice(task,setupIssue,true);
    }
  } finally { finish(task); }
}
downloadModelButton.onclick = downloadModel;
$('retry-model').onclick = downloadModel;

async function search(getClip,recorded=false) {
  const task = begin('search');
  if (!task) return;
  const signal = task.controller.signal;
  void preloadPortraits();
  void document.fonts?.load('1em "Noto Naskh Arabic"','العربية').catch(()=>{});
  try {
    const blob = await getClip(task);
    throwIfCancelled(signal);
    state('Reading the clip','Preparing the audio locally in this browser.',null,'reading');
    const result = await identify(await decode(blob,signal,{recorded}),updateFor(task),readRemembered(localStorageHandle()),signal);
    throwIfCancelled(signal);
    if (await modelFilesAvailable()) setupState = 'cached';
    throwIfCancelled(signal);
    if (result.reason && task.hadResult) {
      notice(task,result.reason);
    } else if (result.accepted) {
      showResult(result.first.remembered ? 'From your saved samples' : 'Possible match',result.first.name,
        result.first.remembered ? 'This resembles a voiceprint you saved in this browser. It’s an estimate, not a verified identification.' : 'This matches a voice in the reference library. It’s an estimate, not a verified identification.',
        result.first.arabic,{match:result.first,voiceReference:result.voiceReference,references:result.references});
    } else {
      showResult('Try another clip','No confident match',result.reason || 'The voice may not be in the library, or the clip may be noisy. Try a clearer passage.','',{voiceReference:result.voiceReference,references:result.references});
    }
    state('Ready to listen again','Play another clip or choose one below.');
  } catch(error) {
    if (signal.aborted) {
      if (setupState !== 'cached') setupState = await modelFilesAvailable() ? 'cached' : 'needed';
      notice(task,'Search cancelled.',setupState === 'needed');
    } else if (error instanceof ModelSetupError) {
      setupInterrupted(error);
      notice(task,setupIssue,true);
    } else {
      notice(task,error.name === 'NotAllowedError' ? 'Allow microphone access in your browser or choose an audio clip.' : error.message || 'Search interrupted. Try again.');
    }
  } finally { finish(task); }
}
function analyze(blob) { return search(() => blob); }
function listen() {
  return search(async task => {
    task.microphone = true;
    const signal = task.controller.signal;
    state('Checking microphone','Allow microphone access to start listening.');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Microphone access requires HTTPS or localhost in a current browser.');
    const stream = await waitForResource(navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,autoGainControl:false,noiseSuppression:false}}),signal,lateStream => lateStream.getTracks().forEach(track => track.stop()));
    try {
      throwIfCancelled(signal);
      return await new Promise((resolve,reject) => {
        const recorder = new MediaRecorder(stream);
        const chunks = [];
        let interval, timer;
        const cleanup = () => {
          clearInterval(interval);
          clearTimeout(timer);
          signal.removeEventListener('abort',abort);
          recorder.onstop = recorder.onerror = recorder.ondataavailable = null;
        };
        const abort = () => {
          cleanup();
          try { if (recorder.state !== 'inactive') recorder.stop(); }
          finally { resolve(null); }
        };
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder.onerror = () => { cleanup(); reject(new Error('Recording interrupted. Try again or choose an audio clip.')); };
        recorder.onstop = () => {
          cleanup();
          if (chunks.length) resolve(new Blob(chunks,{type:recorder.mimeType || chunks[0].type}));
          else reject(new Error('No audio captured. Try again or choose an audio clip.'));
        };
        task.stop = () => {
          if (recorder.state !== 'recording') return;
          clearInterval(interval);
          clearTimeout(timer);
          active('busy');
          state('Finishing the recording','Getting it ready to analyze.');
          recorder.stop();
        };
        recorder.start();
        signal.addEventListener('abort',abort,{once:true});
        active('recording');
        const started = performance.now();
        const tick = () => {
          const elapsed = (performance.now()-started)/1000;
          state('Listening…',`${Math.max(0,Math.ceil(12-elapsed))}s remaining. Tap again to stop early.`,Math.min(1,elapsed/12));
        };
        tick();
        interval = setInterval(tick,500);
        timer = setTimeout(task.stop,12000);
      });
    } finally {
      task.microphone = false;
      stream.getTracks().forEach(track => track.stop());
    }
  },true);
}
record.addEventListener('click', () => {
  if (mode === 'recording') operation?.stop();
  else if (mode === 'idle') void listen();
});
file.addEventListener('change', () => {
  const clip = file.files[0];
  file.value = '';
  if (clip && mode === 'idle') void analyze(clip);
});
window.addEventListener('pagehide',() => {
  cancelOperation();
  renderRemembered();
});
document.addEventListener('visibilitychange',() => {
  if (document.hidden) {
    if (operation?.microphone) cancelOperation();
    renderRemembered();
  }
});
$('remembered-reciters').addEventListener('toggle',() => {
  if (!$('remembered-reciters').open || !rememberedList.querySelector('.forget-confirmation')) renderRemembered();
});
window.addEventListener('storage', event => {
  if (event.key === REMEMBERED_KEY || event.key === null) renderRemembered();
});
renderRemembered();
active('idle');
void modelFilesAvailable().then(available => {
  if (setupState === 'checking') {
    setupState = available ? 'cached' : 'needed';
    renderModelSetup();
  }
}).catch(() => {
  if (setupState === 'checking') {
    setupState = 'needed';
    renderModelSetup();
  }
});
