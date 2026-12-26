import {Platform} from 'react-native';
import {AudioRecorder, AudioManager, decodeAudioData, getAudioDuration} from 'react-native-audio-api';
import * as DocumentPicker from 'expo-document-picker';
import {File} from 'expo-file-system';
import {RATE} from './scoring.js';
import {mono, resample} from './pcm.js';

export const SECONDS = 12;
export async function listen(signal, tick) {
  if (await AudioManager.requestRecordingPermissions() !== 'Granted') {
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
    tick(SECONDS);
    interval = setInterval(() => tick(Math.max(0, SECONDS - Math.floor((Date.now()-start)/1000))),250);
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

export async function chooseAudio() {
  const result = await DocumentPicker.getDocumentAsync({type:'audio/*',copyToCacheDirectory:true});
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  try {
    if ((asset.size ?? file.size) > 25*1024*1024) throw new Error('Choose an audio clip under 25 MB.');
    let audio;
    try {
      const duration = await getAudioDuration(asset.uri);
      if (duration > 300) throw new Error('long');
      audio = await decodeAudioData(asset.uri, RATE);
    } catch (e) {
      if (e.message === 'long') throw new Error('Choose an excerpt shorter than five minutes.');
      throw new Error('QariFind couldn’t read that file. Try MP3, WAV, or M4A.');
    }
    return resample(mono(audio, Math.ceil(audio.sampleRate * 27)),audio.sampleRate,RATE);
  } finally {
    // The picker provided a private cache copy, never delete the original.
    try {if (file.exists) file.delete();} catch {}
  }
}
