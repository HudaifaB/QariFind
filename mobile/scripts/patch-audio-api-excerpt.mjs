// Adds a bounded local-file decoder to the pinned Audio API, retaining the
// ordinary decoder for other callers. A native rebuild is required.
import {readFileSync,writeFileSync} from 'node:fs';
const root=new URL('../node_modules/react-native-audio-api/',import.meta.url);
const {version}=JSON.parse(readFileSync(new URL('package.json',root),'utf8'));
if (version!=='1.0.2') throw new Error('Review the bounded decoder patch for this audio-api version.');

function patch(path,replacements) {
  const file=new URL(path,root);
  let text=readFileSync(file,'utf8');
  for (const [before,after] of replacements) {
    if (text.includes(after)) continue;
    if (text.split(before).length!==2) throw new Error('Unexpected source in '+path);
    text=text.replace(before,after);
  }
  writeFileSync(file,text);
}

const dir='common/cpp/audioapi/';
patch(dir+'decoding/AudioDecoding.h',[
  ['[[nodiscard]] AudioBufferResult decodeWithFilePath(const std::string &path, float sampleRate);',
   '[[nodiscard]] AudioBufferResult decodeWithFilePath(const std::string &path, float sampleRate);\n[[nodiscard]] AudioBufferResult decodeFileExcerpt(const std::string &path, float sampleRate, size_t maxSeconds);']
]);
patch(dir+'decoding/AudioDecoding.cpp',[
  ['#include <map>','#include <map>\n#include <limits>'],
  ['AudioBufferResult decodeAll(decoding::AudioDecoderBackend &decoder) {','AudioBufferResult decodeAll(decoding::AudioDecoderBackend &decoder, size_t maxSeconds = 0) {'],
  [`  const size_t initialCapacity =
      initialDecodeCapacity(decoder.getTotalPcmFrameCount(), outputSampleRate, chunkFrames);`,
   `  const size_t maxFrames = maxSeconds ? static_cast<size_t>(outputSampleRate * maxSeconds)
      : std::numeric_limits<size_t>::max();
  // Bounded excerpts must remain within a reasonable PCM allocation even for
  // unusual multichannel or high-sample-rate inputs.
  if (maxSeconds && (maxFrames == 0 || maxFrames > (8 * 1024 * 1024) / static_cast<size_t>(channels))) {
    return Err("Audio excerpt exceeds the PCM memory limit");
  }
  const size_t initialCapacity = std::min(maxFrames,
      initialDecodeCapacity(decoder.getTotalPcmFrameCount(), outputSampleRate, chunkFrames));`],
  ['  const size_t maxFrames = maxSeconds ? static_cast<size_t>(outputSampleRate * maxSeconds)',
   '  if (maxSeconds && outputSampleRate <= 0) return Err("Invalid decoder sample rate");\n  const size_t maxFrames = maxSeconds ? static_cast<size_t>(outputSampleRate * maxSeconds)'],
  [`  while (true) {
    const size_t framesRead = decoder.readPcmFrames(chunk.data(), chunkFrames);`,
   `  while (framesDecoded < maxFrames) {
    const size_t framesRead = decoder.readPcmFrames(chunk.data(), std::min(chunkFrames, maxFrames - framesDecoded));`],
  ['      audioBuffer->resize(grownDecodeCapacity(audioBuffer->getSize(), framesDecoded + framesRead));',
   '      audioBuffer->resize(std::min(maxFrames, grownDecodeCapacity(audioBuffer->getSize(), framesDecoded + framesRead)));'],
  ['  return withDecoderFromSource<AudioBufferResult>(source, errorMessage, decodeAll);',
   '  return withDecoderFromSource<AudioBufferResult>(source, errorMessage, [](auto &decoder) { return decodeAll(decoder); });'],
  ['AudioBufferResult decodeWithMemoryBlock(const void *data, size_t size, float sampleRate) {',
   `AudioBufferResult decodeFileExcerpt(const std::string &path, float sampleRate, size_t maxSeconds) {
  if (maxSeconds == 0 || maxSeconds > 60) return Err("Invalid excerpt duration");
  return withDecoderFromSource<AudioBufferResult>(
      decoding::LocalFileSource{.path = path, .sampleRate = static_cast<int>(sampleRate)},
      "Cannot decode bounded audio excerpt",
      [maxSeconds](auto &decoder) { return decodeAll(decoder, maxSeconds); });
}

AudioBufferResult decodeWithMemoryBlock(const void *data, size_t size, float sampleRate) {`]
]);
patch(dir+'HostObjects/utils/AudioDecoderHostObject.h',[
  ['  JSI_HOST_FUNCTION_DECL(decodeWithFilePath);','  JSI_HOST_FUNCTION_DECL(decodeWithFilePath);\n  JSI_HOST_FUNCTION_DECL(decodeFileExcerpt);']
]);
patch(dir+'HostObjects/utils/AudioDecoderHostObject.cpp',[
  ['#include <memory>','#include <memory>\n#include <cmath>'],
  ['      JSI_EXPORT_FUNCTION(AudioDecoderHostObject, decodeWithFilePath),','      JSI_EXPORT_FUNCTION(AudioDecoderHostObject, decodeWithFilePath),\n      JSI_EXPORT_FUNCTION(AudioDecoderHostObject, decodeFileExcerpt),'],
  ['JSI_HOST_FUNCTION_IMPL(AudioDecoderHostObject, decodeWithPCMInBase64) {',
   `JSI_HOST_FUNCTION_IMPL(AudioDecoderHostObject, decodeFileExcerpt) {
  if (count != 3 || !args[0].isString() || !args[1].isNumber() || !args[2].isNumber()) {
    throw jsi::JSError(runtime, "Invalid audio excerpt arguments");
  }
  auto sourcePath = args[0].getString(runtime).utf8(runtime);
  auto sampleRate = static_cast<float>(args[1].getNumber());
  auto seconds = args[2].getNumber();
  if (!std::isfinite(sampleRate) || sampleRate <= 0 || !std::isfinite(seconds) || seconds < 1 || seconds > 60) {
    throw jsi::JSError(runtime, "Invalid audio excerpt arguments");
  }
  auto promise = promiseVendor_->createAsyncPromise(
      [sourcePath, sampleRate, maxSeconds = static_cast<size_t>(seconds)]() -> PromiseResolver {
        auto result = audiodecoding::decodeFileExcerpt(sourcePath, sampleRate, maxSeconds);
        if (result.is_err()) return rejectWithMessage(result.unwrap_err());
        return resolveWithAudioBuffer(result.unwrap());
      });
  return promise;
}

JSI_HOST_FUNCTION_IMPL(AudioDecoderHostObject, decodeWithPCMInBase64) {`]
]);
console.log('Bounded native audio excerpt decoder is ready for the next native build.');
