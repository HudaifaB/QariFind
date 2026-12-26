import {readFileSync, writeFileSync} from 'node:fs';

// ONNX Runtime 1.24.3 links to React Native's merged shared library but
// only excludes the older, separate React Native libraries from its AAR.
const gradle = new URL('../node_modules/onnxruntime-react-native/android/build.gradle', import.meta.url);
const original = readFileSync(gradle, 'utf8');
const exclusion = '"**/libreactnative.so",';
const anchor = '      "**/libreact_nativemodule_core.so",';

if (original.includes(exclusion)) {
  console.log('ONNX Runtime already excludes the duplicate React Native library.');
} else {
  if (original.split(anchor).length !== 2) {
    throw new Error('Unexpected ONNX Runtime Android packaging; review the installed version before patching.');
  }
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  writeFileSync(gradle, original.replace(anchor, `      ${exclusion}${newline}${anchor}`));
  console.log('Excluded the duplicate React Native library from ONNX Runtime Android packaging.');
}
