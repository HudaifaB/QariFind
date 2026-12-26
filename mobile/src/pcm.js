export function mono(buffer, limit) {
  const result = new Float32Array(Math.min(buffer.length, limit));
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < result.length; i++) result[i] += channel[i] / buffer.numberOfChannels;
  }
  return result;
}

// Both native paths ask for 16 kHz. Some microphone devices return a different rate.
export function resample(input, source, target) {
  if (source === target) return input;
  if (!Number.isFinite(source) || source < 1) throw new Error('Unsupported microphone sample rate.');
  const ratio = source / target;
  const out = new Float32Array(Math.floor(input.length / ratio));
  if (ratio > 1) {
    // Average over each output interval before discarding input samples.
    for (let i = 0; i < out.length; i++) {
      const start = i * ratio, end = (i + 1) * ratio;
      let sum = 0;
      for (let j = Math.floor(start); j < Math.ceil(end) && j < input.length; j++) {
        sum += input[j] * (Math.min(j + 1, end) - Math.max(j, start));
      }
      out[i] = sum / ratio;
    }
  } else {
    for (let i = 0; i < out.length; i++) {
      const pos = i * ratio, j = Math.floor(pos), t = pos - j;
      out[i] = input[j] * (1 - t) + (input[j + 1] ?? input[j]) * t;
    }
  }
  return out;
}
