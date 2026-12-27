import {throwIfCancelled,waitForResource} from './operation.js';
import {Platform} from 'react-native';
import {AudioRecorder, AudioManager, AudioBuffer, decodeAudioData, getAudioDuration} from 'react-native-audio-api';
import * as DocumentPicker from 'expo-document-picker';
import {File} from 'expo-file-system';
import {RATE,RECORD_SECONDS,EXCERPT_SECONDS,checkFileSize,checkDuration} from './audio-limits.js';
import {mono, resample} from './pcm.js';

export const SECONDS = RECORD_SECONDS;
export async function listen(signal, tick) {
  if (await waitForResource(AudioManager.requestRecordingPermissions(),signal,()=>{}) !== 'Granted') {
    throw new Error('Allow microphone access in Settings to use Listen.');
  }
  if (signal.aborted) return null;
  let recorder, sessionActive = false;
  const samples = new Float32Array(RATE * SECONDS);
  let used = 0, started = false, timeout, interval, done, failure;
  const ended = new Promise(resolve => {done = resolve;});
  const check = result => {
    if (result?.status === 'error') throw new Error(result.message || 'Microphone unavailable.');
  };
  signal.addEventListener('abort',done,{once:true});
  try {
    // iOS defaults to a playback-only AVAudioSession, which cannot start an input node.
    // Use measurement mode for clear speaker features, and release the session after recording.
    if (Platform.OS === 'ios') {
      AudioManager.setSystemOptions({ios:{category:'playAndRecord',mode:'measurement',options:['defaultToSpeaker','mixWithOthers'],notifyOthersOnDeactivation:true}});
      await AudioManager.setAudioSessionActivity(true);
      sessionActive = true;
    }
    if (signal.aborted) return null;
    recorder = new AudioRecorder();
    recorder.onError(event => {
      failure = new Error(event?.message || 'Microphone stopped unexpectedly. Try again.');
      done();
    });
    check(recorder.onAudioReady({sampleRate:RATE, bufferLength:1600, channelCount:1}, ({buffer,numFrames}) => {
      if (signal.aborted || failure) return;
      try {
        const chunk = resample(mono(buffer,numFrames),buffer.sampleRate,RATE);
        const part = chunk.subarray(0,samples.length-used);
        samples.set(part,used); used += part.length;
        if (used === samples.length) done();
      } catch (e) {failure=e;done();}
    }));
    check(await recorder.start());
    started = true;
    if (signal.aborted) return null;
    const start = Date.now();
    let last = SECONDS;
    tick(last);
    interval = setInterval(() => {
      const next=Math.max(0, SECONDS-Math.floor((Date.now()-start)/1000));
      if (next!==last) {last=next;tick(next);}
    },250);
    timeout = setTimeout(done,(SECONDS+1)*1000);
    await ended;
    if (failure) throw failure;
    return signal.aborted ? null : samples.slice(0,used);
  } finally {
    clearTimeout(timeout); clearInterval(interval);
    signal.removeEventListener('abort',done);
    try {
      if (started) await recorder.stop();
    } finally {
      try {
        recorder?.clearOnAudioReady();
        recorder?.clearOnError();
      } finally {
        if (sessionActive) {
          try {await AudioManager.setAudioSessionActivity(false);} catch (e) {console.warn('Could not release the audio session:', e.message);}
        }
      }
    }
  }
}

export async function chooseAudio(signal,onSelected=()=>{}) {
  const result = await DocumentPicker.getDocumentAsync({type:'audio/*',copyToCacheDirectory:true});
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  try {
    throwIfCancelled(signal);
    onSelected();
    checkFileSize(file.size ?? asset.size);
    let audio;
    try {
      const duration = await getAudioDuration(asset.uri);
      checkDuration(duration);
      throwIfCancelled(signal);
      const decoder=globalThis.createAudioDecoder();
      if (typeof decoder.decodeFileExcerpt==='function') {
        const localPath=decodeURIComponent(asset.uri.replace(/^file:\/\//,''));
        audio=new AudioBuffer(await decoder.decodeFileExcerpt(localPath,RATE,EXCERPT_SECONDS));
      } else {
        // Existing development clients retain the duration-bounded path until rebuilt.
        audio=await decodeAudioData(asset.uri,RATE);
      }
    } catch (e) {
      throwIfCancelled(signal);
      if (e.message?.startsWith('This file is too long') || e.message?.startsWith('Could not determine')) throw e;
      throw new Error('QariFind couldn’t read the audio file. Try MP3, WAV or M4A.');
    }
    throwIfCancelled(signal);
    return resample(mono(audio, Math.ceil(audio.sampleRate * EXCERPT_SECONDS)),audio.sampleRate,RATE);
  } finally {
    // The picker provided a private cache copy, never delete the original.
    try {if (file.exists) file.delete();} catch {}
  }
}
