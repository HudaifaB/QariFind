import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const path = resolve('node_modules/expo-modules-core/src/sweet/setUpJsLogger.fx.ts');
const text = readFileSync(path, 'utf8');
const before = '&& NativeJSLogger) {';
const after = "&& NativeJSLogger && typeof NativeJSLogger.addListener === 'function') {";
if (text.includes(after)) console.log('Expo logger guard already applied.');
else if (text.split(before).length === 2) {
  writeFileSync(path, text.replace(before, after));
  console.log('Applied Expo SDK 54 optional logger compatibility guard.');
} else throw new Error('Unexpected Expo logger source; review the installed version before patching.');
