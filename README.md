# QariFind

**Find the voice behind a Qur’an recitation.** QariFind is a privacy-focused, Shazam-inspired reciter identification prototype. Play a recitation near your microphone or select an audio clip, and a pretrained speaker-recognition model compares the voice against a reference gallery directly in your browser.

![QariFind desktop browser interface with microphone and audio-file controls](docs/screenshots/desktop-home.jpg)

[Getting started](#getting-started) · [Features](#features) · [How it works](#recognition-pipeline) · [Troubleshooting](#troubleshooting) · [Native mobile app](mobile/README.md)

## Features

- **Microphone recognition:** capture up to 12 seconds of a recitation playing nearby.
- **Audio-file recognition:** analyze a short excerpt from a local recording.
- **On-device inference:** compares voices using a pretrained ECAPA-TDNN speaker encoder and ONNX Runtime Web. No account, backend or audio upload.
- **Match feedback:** mark a suggested reciter correct or incorrect.
- **Remember a reciter:** explicitly save a local voiceprint so later searches in the same browser can compare against it, in addition to the built-in gallery.
- **Uncertainty handling:** weak or ambiguous results return **No confident match** rather than forcing a guess.
- **Responsive interface:** works in a modern desktop or mobile browser. A separate [native iPhone and Android prototype](mobile/README.md) is also available in this repository.

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) **22.12 or newer** (includes npm)
- [Git](https://git-scm.com/downloads) if you are cloning the repository
- A modern browser, such as Chrome, Edge, Safari or Firefox, with microphone and WebAssembly support
- Internet access for the initial dependency installation and the first model download (approximately 85 MB)

### Install and run

Open PowerShell on Windows, or Terminal on macOS/Linux, in the folder where you want to keep the project:

```sh
git clone https://github.com/HudaifaB/QariFind.git
cd QariFind
npm ci
npm run dev
```

Alternatively, use **Code → Download ZIP** on GitHub, extract it, open the folder containing `package.json`, and run the last two commands.

Open the local URL printed by Vite (normally **http://localhost:5173**). The browser app runs from the repository root; you do not need the `mobile/` directory or Xcode for desktop testing.

> Before searching for the first time, choose **Download model** to prepare the pinned model and gallery (approximately 85 MB). You can also start a search and let the download finish before voice comparison. The browser caches these assets if storage permits, so subsequent searches can reuse them. Keep the terminal running while you use the app.

### Use QariFind

1. Click the green **Listen** dial and allow microphone access. Play a clear, solo recitation on another device or speaker; keep it near the microphone. Let the 12-second recording finish, or tap the dial again to stop early.
2. Alternatively, click **Choose an audio clip** and select a recording. Clips must be six seconds to five minutes long and no larger than 25 MB. QariFind analyzes at most the first 27 seconds. MP3 and WAV are good starting formats; other supported formats depend on your browser.
3. Wait for the voice comparison. If the app returns a possible match, choose **Correct** or **Incorrect**. If it cannot confidently identify the voice, try a cleaner passage.
   - After confirming a correct match, choose **Save another sample** to add the voiceprint to that reciter's local references.
4. After an incorrect or no-match result, enter the actual reciter's name under **Reciter’s name (if known)**.
   - **Remember this reciter** enrolls a voiceprint when the clip is suitable for enrollment. Similar names from the built-in and remembered libraries are offered as choices. Select an existing reciter to add the sample under their identity, or choose **Remember as a different reciter**. Future searches check the saved sample. Save only public reciters whose names you know.
5. Open **Remembered reciters** to review your local gallery or use **Forget** to remove a reciter's saved voiceprints.

## Screenshots

The screenshots below were captured from the current browser implementation. The no-match example is a genuine quiet-input rejection, not a simulated identification result.

### Responsive browser layout

<img src="docs/screenshots/mobile-browser.jpg" alt="QariFind in a narrow mobile browser viewport" width="320">

### Handling an uncertain result

![Actual no-confident-match result with correction controls](docs/screenshots/desktop-no-match.jpg)

## Technology and architecture

| Layer | Technology |
| --- | --- |
| Frontend | JavaScript (ES modules), HTML, CSS, Vite |
| Audio input | MediaRecorder API and Web Audio API |
| Inference | ONNX Runtime Web (CPU/WebAssembly), pretrained ECAPA-TDNN encoder |
| Matching | Speaker embeddings, LDA projection and cosine similarity |
| Local persistence | Browser Cache Storage and `localStorage` |
| Tests | Node.js built-in test runner |

### Recognition pipeline

1. Capture microphone input with MediaRecorder or decode a user-selected file with the Web Audio API.
2. Convert the audio to 16 kHz mono and select usable six-second windows using a three-second hop.
3. Generate speaker embeddings with the pretrained ECAPA-TDNN ONNX model. Normalize and project them with the gallery's supplied LDA transform.
4. Compare each projected embedding with reference centroids using cosine similarity. Keep the best reference for each reciter and average scores across windows. Compare against remembered voiceprints when present.
5. Apply the similarity threshold and runner-up separation rule. Reject a weak or ambiguous result instead of presenting it as verified identity.

QariFind performs speaker/voice comparison, **not recording fingerprinting**. It does not train the underlying model or verify that the input is Qur’an. The cutoffs are prototype heuristics, not calibrated confidence percentages.

## Development and production build

The public tester build is hosted at [QariFind on GitHub Pages](https://hudaifab.github.io/QariFind/). On iPhone, open it in Safari, tap Share, then Add to Home Screen. Allow microphone access when prompted, or choose a local audio clip. The initial model download requires internet access and can be started before searching. Feedback and remembered reciters remain on the tester's device.

From the repository root:

```sh
npm test          # Run the repository's automated tests
npm run build     # Generate the production site in dist/
npm run preview   # Preview the production build locally
```

The production build can be deployed to a static HTTPS host. If you use the browser app on an actual phone via another machine, serve it over HTTPS. A plain `http://192.168.x.x` LAN URL normally does not qualify as a secure context for microphone access; localhost or HTTPS does. Choosing a local audio clip remains an alternative when microphone access is unavailable.

Optional: create a local `.env` file with `VITE_MODEL_ROOT` pointing to a directory or compatible HTTPS mirror containing the **exact** pinned `ecapa.onnx`, `gallery.json` and `gallery.bin` files. Restart Vite after changing the setting. Do not commit model binaries or recordings.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| `npm` or `node` is not recognized | Install Node.js 22.12+ and reopen your terminal. Check with `node -v` and `npm -v`. |
| The site is not loading | Ensure `npm run dev` is still running and open the URL Vite prints. If another port is in use, Vite may select a different port. |
| Microphone unavailable | Use localhost or HTTPS, grant the site microphone permission, and check the system's microphone privacy settings. You can also choose a local audio clip. |
| First search takes a long time | The model download is about 85 MB. Choose **Download model** beforehand on a reliable connection, or follow the download progress after starting a search. Subsequent runs may use cached files. |
| Could not read the clip | Try an MP3 or WAV excerpt from six seconds to five minutes and under 25 MB. Avoid silence, multiple speakers and substantial background noise. |
| No confident match | The voice may be missing from the gallery, the passage may be too quiet, or the similarities may be too close. Try a clear recording or enroll a known public reciter. |
| Remembered reciter is not recognized later | Test another clear recording; enroll two or three representative clips under the same name. A single reference does not guarantee recognition across sessions. |
| Saved reciters disappeared | They are stored only in the browser/profile and site origin where you enrolled them. Private browsing, a different port/origin or clearing site data can separate or remove them. |

## Privacy, storage and limitations

Audio is processed in the browser, not uploaded or stored by QariFind. Mic tracks stop when capture ends. The model download is a normal outbound request, and cached assets may be evicted by the browser.

Feedback stores up to 250 recent entries with the predicted reciter (if any), rating and time. Older entries may contain a corrected name. Feedback alone contains no recordings or voiceprints and does not retrain the model. Explicit enrollment stores the reciter's name, an optional built-in reciter ID, and a derived voiceprint locally, not the recording. The browser library supports up to 30 reciters with up to three recent references per reciter. Clearing site data removes saved information; nothing is synced between browsers, devices or the native app.

This is an early prototype, not a tool for verifying anyone's identity. Similar voices, differing microphones/recording conditions, and unseen speakers can produce errors. To evaluate accuracy, use permitted, independent recordings not used by the gallery; split by recording session, include unknown reciters, speech, silence and background noise, and report top-1 accuracy, rejection/false-accept rates and phone latency on a held-out set. A single successful clip checks the data path, not general accuracy.

## Model and source credits

QariFind uses [Khadija Yahya's Quraa voiceprint assets](https://huggingface.co/KhadijaYahya/quraa-models), pinned to `2a252388866d813acb7cc73e73f945caf62946d3`. The published assets are marked Apache-2.0 and adapt [SpeechBrain's ECAPA-TDNN speaker encoder](https://huggingface.co/speechbrain/spkrec-ecapa-voxceleb). [Quraa](https://github.com/Khadigayahya/quraa) is the upstream project and a similar demo; QariFind implements its own interface and matching flow using the published model format. The upstream gallery derives from MP3Quran and EveryAyah. No recordings are included in this repository; model licensing does not establish rights to those original recordings.

Reference-library portraits with source and license credits are recorded in [mobile/assets/reciters/credits.json](mobile/assets/reciters/credits.json). If no sourced portrait is available, the built-in reciter has an initials avatar. User-added reciters have no avatar.

## Native mobile app

The browser prototype described here is in the repository root. The [React Native / Expo project](mobile/) lives separately in `mobile/`, with platform-specific setup and development instructions in its [README](mobile/README.md). The iOS development build has been run on an iPhone 16 Pro; broader recognition evaluation and Android native-device testing remain to be done.
