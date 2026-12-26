# QariFind

Mobile-first Qur’an reciter identification prototype. Play a recitation near the microphone or choose a short audio file, and the browser compares the voice with an existing reciter reference library. No account, audio upload, or backend.

## Native iPhone and Android prototype

The [mobile app](mobile/README.md) uses React Native/Expo, on-device ONNX inference, microphone/file input and locally remembered reciters. The iOS development build has been run on a physical iPhone 16 Pro. This is separate from the browser prototype below.

## Run it

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Play a recording from another phone or a speaker, tap the listening button, and let the 12-second capture finish. You can also choose a file (at least six seconds, at most 25 MB). Only the first 27 seconds are analyzed. The first analysis downloads about 85 MB of model data, which the browser caches if storage allows.

```sh
npm test
npm run build
npm run preview
```

Deploy `dist/` on an HTTPS static host. For a real phone, use an HTTPS preview or deploy; a plain LAN IP cannot normally use the microphone. The file-picker is a fallback if permission is denied. Optional: set `VITE_MODEL_ROOT` to a directory or compatible HTTPS mirror containing the exact three pinned model assets. Do not add recitation recordings or model files to Git.

After a match, select **Correct** or **Incorrect**. If the match was incorrect or there was no confident match, **Who was it?** lets you optionally save the actual reciter’s name. You can correct the name while the result is on screen. The 250 most recent entries stay in this browser, along with the predicted reciter (if any), your correction (if provided), and the rating time. No audio or voiceprints are stored with the feedback, and it is not sent to a server or used to update the model. Clearing site data removes it. Search errors don’t show feedback controls.

### Remember a public reciter
After an incorrect or no-match result, enter the reciter’s name and choose **Remember this reciter** instead of **Save name**. A usable clip is required; play a clear solo recitation for at least six seconds. Saving a name alone always remains a note. The remember button explicitly saves a derived voiceprint, not the recording. Existing notes don’t contain voiceprints; replay those clips to enroll.

Before showing a result, later searches compare against both the built-in gallery and remembered voices. A remembered match has its own label and a conservative cutoff. These thresholds are not calibrated; test with a different recording of the same reciter before relying on a match. The app saves up to 30 reciters in this browser and keeps up to three recent references for each name. **Remembered reciters → Forget** removes a reciter’s voiceprints. Clearing site data also removes them. Nothing is uploaded, synced between devices, or used to retrain the model.

## How it works

1. MediaRecorder captures a short microphone clip. Web Audio decodes and resamples it to 16 kHz, and QariFind averages the channels to mono.
2. QariFind selects nonquiet six-second windows (three-second hop) and runs ECAPA-TDNN with ONNX Runtime Web's CPU/WASM backend.
3. For each embedding, compute the unit vector, center it, project it using the gallery’s LDA transform, and compare it with gallery centroids by cosine similarity. Keep the best reference per reciter and average each reciter's score across windows.
4. Reject a result below the similarity floor published by the gallery or when the runner-up is too close. These are prototype heuristics, not calibrated confidence percentages. There is **no hard check that the input is Qur’an**.

There is no audio analytics or logging service. Mic tracks stop when capture ends, and audio is neither uploaded nor saved by the app. Voiceprints are discarded after the result unless you explicitly remember a public reciter in this browser. The model download itself is a normal outbound request. Voiceprints are intended for matching public recitation recordings, not for identity verification or identifying private speakers.

## Model and source credits

Uses [Khadija Yahya's Quraa voiceprint assets](https://huggingface.co/KhadijaYahya/quraa-models), pinned to `2a252388866d813acb7cc73e73f945caf62946d3`. The assets are marked Apache-2.0 and adapt [SpeechBrain’s ECAPA-TDNN speaker encoder](https://huggingface.co/speechbrain/spkrec-ecapa-voxceleb). [Quraa](https://github.com/Khadigayahya/quraa) is the upstream project and a similar demo; QariFind implements its own interface and matching flow using the published model format. The upstream gallery derives from MP3Quran and EveryAyah; this repo includes no recordings. Do not assume the model license grants rights to the source recordings.

## Evaluation plan

Use independent or permitted recordings **not used by the gallery**. Split by session/source, not random excerpts from the same file. Evaluate clean files and playback re-recorded on phones. Include reciters absent from the gallery, normal speech, silence, background noise, and multiple voices. On a validation set choose similarity and gap thresholds; then report known-speaker top-1 accuracy and rejection rate, false accepts on unknown audio, and phone latency on a held-out test set. A single successful clip checks the data path, not general accuracy.

## Product direction

The browser app provides a no-install portfolio demo on phones and desktops. The native mobile prototype is available in `mobile/`; both need broader held-out recognition evaluation. A dedicated desktop app is a lower priority.
