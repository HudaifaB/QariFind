# QariFind Mobile

React Native/Expo prototype for iOS and Android. Tap **Listen** to capture about 12 seconds, or choose an audio excerpt. The phone uses QariFind's pinned pretrained speaker model, gallery and matching rules. The iOS app was installed, launched and microphone recording tested on a physical iPhone 16 Pro running iOS 27. Recognition accuracy across independent recordings remains to be evaluated. Android JavaScript bundling was checked; Android native deployment has not been tested.

## Run on iPhone

Requires a Mac with Xcode (including iOS platform support), Node.js 22.13 or newer, Watchman and CocoaPods. For local setup see the [Expo development-build guide](https://docs.expo.dev/develop/development-builds/introduction/). The app includes native ONNX and audio modules, so Expo Go is not sufficient.

From this `mobile/` directory:

```sh
npm ci
npm run prepare:ios
cd ios
pod install
open QariFind.xcworkspace
```

The repository intentionally includes only the native project source, not generated Pods, the large ONNX framework, derived data or signing credentials. `prepare:ios` applies the optional Expo logging guard and downloads a SHA-512-verified official Microsoft NuGet iOS framework (approximately 150 MB), used because the ONNX Runtime CocoaPods download host had a certificate configuration error. The npm wrapper is 1.24.3; the native pod is pinned to 1.30.0. On Xcode 27, the committed scene lifecycle and `fmt` compatibility patches are needed. Do not regenerate this native tree using `expo prebuild --clean` without preserving the patches.

In Xcode, select the **QariFind** scheme and your connected iPhone, select your own Personal Team under Signing & Capabilities, enable Developer Mode on the phone and click Run. If the phone requests developer-profile trust, do that in its Settings. No Apple Developer paid subscription is required for a local personal development build. On Xcode 27, the Expo CLI may not detect the Simulator; using Xcode instead avoids that issue.

Start Metro from `mobile/`:

```sh
npm start -- --lan
```

Keep the phone and Mac on the same network and open QariFind. Reuse the Metro server for ordinary JavaScript edits; native changes require a new signed Xcode build. If dependencies are reinstalled, run `npm run prepare:ios` again to reapply the logger guard.

## Run Android

Install Android Studio and the Android SDK, then connect an Android device with USB debugging or start an emulator. From `mobile/`:

```sh
npm ci
npx expo run:android
```

## Android tester APK

From `mobile/`, sign in to your Expo account and run:

```sh
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

The preview profile creates a signed, standalone APK through Expo's internal distribution service. Share the installation URL after the build succeeds. Testers may need to allow app installation from the browser they use to download the APK. They can run the app without Metro. The initial model download needs internet access and can be started before searching.

`npm ci` applies the shared bounded audio excerpt decoder patch and Android compatibility fixes for Audio API 1.0.2's legacy architecture spec (missing `getSystemVolume`) and ONNX Runtime React Native 1.24.3's packaging (duplicate `libreactnative.so`).

## Checks and device testing

- `npm test`: scoring, remembered storage, feedback, PCM conversion.
- `npm run check`: iOS and Android JavaScript bundles (not native builds).
- Try microphone permission denial/grant, a known reciter, silence, an unfamiliar public reciter, then Remember this reciter and test a different recording. Tap the name field to verify it scrolls above the keyboard, save a reference, reopen the app, replay, and Forget. Test cancellation and backgrounding to ensure recording stops.

## Storage and model

Correct/Incorrect are local feedback. **Remember this reciter** stores a name plus voiceprint (not a recording), with up to three reference samples per reciter. A suggested similar name can be selected to link the sample to an existing identity, including a built-in reciter ID. Users can choose to keep a differently named reciter separate. **Save another sample** adds a reference without reporting a correct result as incorrect. Browser and mobile storage are separate. Forget removes saved samples. No account, backend or audio upload is used. Microphone audio stays in memory; file picker copies to temporary local storage and removes the copy after analysis. OS backups may include saved app data.

Choose **Download model** before the first search to prepare about 85 MB of pinned model assets, or start a search and finish the download before voice comparison. Future analysis can run offline while the model files remain cached. Audio files must be no larger than 25 MB and last six seconds to five minutes. Up to the first 27 seconds are analyzed. A rebuilt native app decodes only that excerpt using the pinned Audio API patch; older development builds keep the five-minute duration-bounded decoder until rebuilt. Similarity scores are not calibrated probabilities. Saved voiceprints may not generalize to other recordings.

Model credits: [Khadija Yahya's Quraa models](https://huggingface.co/KhadijaYahya/quraa-models) (Apache-2.0; pinned commit `2a252388866d813acb7cc73e73f945caf62946d3`), based on SpeechBrain ECAPA-TDNN. See the [root README](../README.md) for upstream credits and evaluation plan. No model files or recitation recordings are committed.
