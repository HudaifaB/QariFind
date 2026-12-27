# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

Everyday Qur’an listeners who hear an unfamiliar reciter and want to identify the voice so they can find that reciter's recordings again. They may be listening to a recitation on a nearby speaker or device, or already have an audio clip on their own device.

## Product Purpose

QariFind helps listeners discover who is reciting. It is currently a working prototype with the goal of becoming a polished consumer app. Success means a listener can start a search easily, understand its outcome, and confidently take the next step even when recognition is uncertain.

## Positioning

QariFind brings Shazam-inspired discovery to Qur’an recitation through speaker recognition. It compares the voice in a short excerpt with a reference gallery using a pretrained speaker encoder on the user's device. An optional personal gallery of remembered public reciters supplements the built-in references.

## Operating Context

This record is shared by the responsive browser app at the repository root and the native iOS and Android app in `mobile/`. Future work should respect the interaction conventions of the platform being designed for.

- The typical search starts by tapping Listen while a clear, solo recitation plays nearby, or by choosing a local audio clip.
- Microphone capture lasts up to 12 seconds. Audio-file analysis uses up to the first 27 seconds of a suitable clip of at least six seconds, under the platform's file limits.
- Users can download approximately 85 MB of pinned model and gallery assets before the first search, or let the download finish before the first voice comparison. Subsequent searches can reuse cached assets when available.
- Browser microphone capture requires permission and a secure context. The file picker provides an alternate input path. Native recording likewise requires platform microphone permission.
- The library is local to the browser profile and origin or native app installation. Browser and native data do not sync.

## Capabilities and Constraints

- Recognize likely reciters using speaker embeddings from a pretrained ECAPA-TDNN model, a supplied reference gallery, and similarity-based matching. Input is not checked for Qur’an content, and the app cannot verify someone's identity.
- Explain weak or ambiguous results and offer another search. Similarity thresholds are prototype heuristics; no calibrated confidence percentage or validated accuracy claim exists.
- Allow users to confirm or reject a suggested match as local feedback. Feedback alone does not alter the recognition model or gallery.
- Allow explicit enrollment of suitable excerpts from known public reciters, supplementary samples after a correct match, and removal of remembered reciters. A remembered reference contains the name, an optional built-in reciter ID, and a derived voiceprint. Similar-name suggestions require an explicit choice to link the sample to an existing reciter. A saved sample may not generalize to every recording.
- Analyze audio locally without an account, backend or audio upload. Do not retain the original recording; native file selections may have temporary local copies during analysis. Stop microphone capture when it ends.
- Keep feedback and enrolled voiceprints on the user's device. Explain the effects of clearing local data and the distinction between recording, feedback and voiceprint storage.
- The browser and native apps use the same pinned model format and matching approach. Preserve compatibility with existing data and platform-specific constraints.
- Independent recognition evaluation and broader native device testing remain open. Commercial distribution and release requirements have not yet been established.

## Brand Commitments

- The product name is QariFind. Existing public-facing language includes “Find the voice behind a Qur’an recitation.”
- Use clear, respectful, approachable language about Qur’an recitation and public reciters. Name recognition outcomes honestly and use “Remember this reciter” and “Save another sample” consistently.
- Existing product identity assets are `public/icon.png`, `mobile/assets/icon.png`, and `mobile/assets/adaptive.png`.
- Preserve model attribution to Khadija Yahya's Quraa assets and SpeechBrain where relevant. See the root README for model provenance and repository licensing notes.

## Evidence on Hand

- The root `README.md` documents browser functionality, technical constraints, privacy, troubleshooting and the public tester build. `mobile/README.md` documents the native prototype, storage, and device testing status.
- Existing browser screenshots are in `docs/screenshots/desktop-home.jpg`, `docs/screenshots/mobile-browser.jpg`, and `docs/screenshots/desktop-no-match.jpg`. The no-match screenshot records a genuine quiet-input rejection.
- The iOS development build has run on a physical iPhone 16 Pro; Android JavaScript bundling has been checked. Independent accuracy evaluation and Android native deployment testing are still outstanding.
- No recitation recordings, model binaries, verified accuracy metrics or user testimonials are supplied in the repository.

## Product Principles

- Make listening and recognition immediate and understandable for a casual user.
- Earn trust by acknowledging uncertain matches and making recovery straightforward.
- Keep the user's audio and recognition data private by default; make voiceprint enrollment explicit and reversible.
- Respect the context of Qur’an recitation and identify public reciters responsibly.
- Keep the core discovery and recognition experience coherent across browser, iOS and Android while respecting platform affordances.

## Accessibility & Inclusion

The browser interface includes accessible control names, live status announcements and Arabic name support with right-to-left text direction. The native app includes accessible control names, roles and live result updates. Preserve these capabilities across future work; a formal accessibility conformance target is not yet established.
