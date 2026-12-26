// Use Microsoft's version-matched NuGet iOS binary when the official pod CDN is unavailable.
// The archive's SHA-512 is pinned to the value published by api.nuget.org.
import {createHash} from 'node:crypto';
import {createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, copyFileSync, readFileSync, writeFileSync, renameSync, rmSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = join(root, 'ios', 'vendor');
const target = join(vendor, 'onnxruntime-c');
const hash = 'xTgo+P2WWI1BrKQb91+G8YR1s/SFH07xZuc42kdgS2I6GLGOAKnMVhFqCk7nmce6L6ajho8wAcqixYAiwfE79g==';
const source = 'https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/1.30.0/microsoft.ml.onnxruntime.1.30.0.nupkg';
const marker = join(target,'source-sha512.txt');
if (existsSync(target)) {
  if (existsSync(marker) && readFileSync(marker, 'utf8').trim() === hash && existsSync(join(target,'onnxruntime.xcframework','Info.plist')) && existsSync(join(target,'Headers','onnxruntime_cxx_api.h'))) {
    console.log('Verified-source ONNX Runtime local pod already prepared.');
  } else throw new Error('Existing local ONNX pod has no matching preparation marker. Move it aside before running again.');
} else {
  mkdirSync(vendor, {recursive:true});
  const work = mkdtempSync(join(vendor,'.prepare-ort-'));
  const archive = process.env.QARIFIND_ORT_NUGET ? resolve(process.env.QARIFIND_ORT_NUGET) : join(work, 'ort.nupkg');
  function run(command,args) {
    const result = spawnSync(command,args,{stdio:'inherit'});
    if (result.status !== 0) throw new Error(`${command} failed: ${result.error?.message ?? result.status}`);
  }
  try {
    if (!process.env.QARIFIND_ORT_NUGET) run('/usr/bin/curl',['--proto','=https','--fail','--location','--retry','2',source,'--output',archive]);
    const digest = createHash('sha512');
    for await (const chunk of createReadStream(archive)) digest.update(chunk);
    if (digest.digest('base64') !== hash) throw new Error('ONNX Runtime NuGet SHA-512 does not match the pinned Microsoft artifact.');
    run('/usr/bin/unzip',['-q',archive,'runtimes/ios/native/onnxruntime.xcframework.zip','LICENSE','-d',work]);
    const pod = join(work,'pod');mkdirSync(join(pod,'Headers'),{recursive:true});
    run('/usr/bin/unzip',['-q',join(work,'runtimes/ios/native/onnxruntime.xcframework.zip'),'-d',pod]);
    const headers=join(pod,'onnxruntime.xcframework','ios-arm64','onnxruntime.framework','Headers');
    for (const header of readdirSync(headers)) if (header.endsWith('.h')) copyFileSync(join(headers,header),join(pod,'Headers',header));
    if (!existsSync(join(pod,'Headers','onnxruntime_cxx_api.h'))) throw new Error('ONNX Runtime C++ headers are missing.');
    copyFileSync(join(work,'LICENSE'),join(pod,'LICENSE'));
    copyFileSync(join(root,'scripts','onnxruntime-c.podspec.json'),join(pod,'onnxruntime-c.podspec.json'));
    writeFileSync(join(pod,'source-sha512.txt'),hash+'\n');
    renameSync(pod,target);
    console.log('Prepared Microsoft ONNX Runtime 1.30.0 local iOS pod.');
  } finally {rmSync(work,{recursive:true,force:true});}
}
