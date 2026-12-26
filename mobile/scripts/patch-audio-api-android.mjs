import {readFileSync, writeFileSync} from 'node:fs';

// Audio API 1.0.2 implements getSystemVolume in Kotlin but omits the
// method from its bundled legacy React Native Java spec.
const spec = new URL('../node_modules/react-native-audio-api/android/src/oldarch/NativeAudioAPIModuleSpec.java', import.meta.url);
const original = readFileSync(spec, 'utf8');
const declaration = 'public abstract double getSystemVolume();';
const anchor = '  public abstract void observeVolumeChanges(boolean enabled);';

if (original.includes(declaration)) {
  console.log('Android Audio API legacy spec already includes getSystemVolume.');
} else {
  if (original.split(anchor).length !== 2) {
    throw new Error('Unexpected Android Audio API legacy spec; review the installed version before patching.');
  }
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const method = ['', '  @ReactMethod(isBlockingSynchronousMethod = true)', '  @DoNotStrip', `  ${declaration}`].join(newline);
  writeFileSync(spec, original.replace(anchor, `${anchor}${newline}${method}`));
  console.log('Patched Android Audio API legacy spec for getSystemVolume.');
}
