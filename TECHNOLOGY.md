# Technology and production architecture

## Product contract

Kaibaraha Sanchaya treats handwriting as a live input method, not as a document scan. Ink must appear under the pointer immediately, recognition must never block drawing, and a late model response must never overwrite a newer one. The final value is ordinary Unicode text that works with copy/paste, search, screen readers, databases, and the web platform.

## Browser input and ink rendering

The canvas uses Pointer Events, so pen, touch, trackpad-driven pointers, and mice share one event pipeline. `setPointerCapture()` keeps the stroke connected if the pointer briefly leaves the surface. `getCoalescedEvents()` consumes the higher-frequency samples browsers retain between animation frames. Points are stored as normalized coordinates, which lets the ink survive responsive canvas resizing without distortion.

Each sample stores `(x, y, pressure, width, timestamp)`. The static build renders short round-capped line segments. A production renderer can add predicted events and curve fitting, but recognition should always receive the raw samples as well as any raster preview.

## Recognition lifecycle

The UI uses a small recognizer boundary:

```text
recognize({ language, strokes, raster, revision })
  -> { text, confidence, alternatives, modelVersion }
```

After `pointerup`, the app waits 650 ms. Another stroke resets that timer. Every request receives a monotonically increasing revision; a response is applied only if its revision is still current. This prevents an older, slower request from replacing text recognized from newer ink.

The prototype uses a persistent Tesseract.js web worker and changes it only when the language changes. It crops whitespace, normalizes the ink to a high-contrast single-line image, and uses Tesseract's single-line segmentation mode. This is a functional fallback, not the target recognizer.

### Production recognizer

Use an online-handwriting model that consumes ordered strokes rather than only pixels. Stroke order, direction, velocity, pauses, and pressure are strong signals that raster OCR discards. Two viable deployments are:

1. An on-device ONNX/WebGPU model for supported scripts. This gives private, offline, low-latency recognition after the model is cached.
2. A versioned HTTPS inference service for broader coverage. Send normalized stroke arrays, the BCP 47 language tag, optional preceding text context, and a request revision. Return an N-best candidate list and calibrated confidence.

The server should dynamically batch requests, enforce a strict payload limit, discard raw strokes after inference unless the user explicitly opts into improving the model, and publish model/version metadata with every response. WebSocket streaming is useful only when the model supports incremental decoding; ordinary cancellable `fetch` requests are simpler for pause-after-stroke recognition.

## Multilingual model registry

"Any language" is a capability architecture, not a single universal accuracy promise. Maintain a registry rather than hard-coding language logic into the UI:

```json
{
  "kn": { "recognizer": "strokes-v3", "ime": "kn-transliteration", "script": "Knda" },
  "ta": { "recognizer": "strokes-v2", "ime": "ta-transliteration", "script": "Taml" },
  "en": { "recognizer": "latin-v4", "ime": null, "script": "Latn" }
}
```

Use BCP 47 language tags at the product boundary and map them to model-specific codes internally. A language should appear as generally available only after script coverage, word error rate, device latency, and IME correction pass release thresholds. Script detection can suggest a language, but the user must remain in control.

## Unicode and correction

Recognition output is normalized at the service boundary (normally NFC, with script-specific tests) and inserted into a native `<textarea>`. The prototype binds Wikimedia jQuery.IME to that textarea. It also exposes an on-screen Roman-key pad and passes those keys to jQuery.IME's loaded transliteration engine; the same rules therefore work without an installed OS keyboard layout.

Production correction should add:

- N-best word candidates anchored to the current recognition span
- grapheme-aware deletion using `Intl.Segmenter`, so a visible akshara is not torn apart
- explicit replace/append behavior when new ink follows edited text
- language-specific punctuation and numerals on the on-screen pad
- undo history shared by recognition replacements and manual corrections

IME transliteration corrects text entry; it does not improve the handwriting model by itself. Accepted candidates and edits can become training feedback only with clear, opt-in consent.

## Privacy, security, and resilience

- Draw locally and keep raw strokes in memory by default.
- Prefer on-device recognition; visibly disclose when a language requires server inference.
- Do not log ink, recognized text, or surrounding context by default.
- Apply Content Security Policy, Subresource Integrity, dependency pinning, and self-hosted runtime/model files before production.
- Limit stroke count, point count, request size, and recognition frequency to prevent resource exhaustion.
- Make the editor usable if recognition or jQuery.IME fails: ink remains, manual Unicode editing remains, and retries are explicit.
- Cache model files with a service worker only after showing their size and storage impact.

## Quality measurement

Track character error rate and word error rate by language, device class, input tool, and model version. Also measure time-to-first-ink, pause-to-result latency (p50/p95), candidate acceptance, manual edit distance, failed model loads, and the rate at which users undo automatic replacements. Build evaluation sets with multiple writers, ages, writing speeds, left/right-handed input, and low-cost touch hardware; printed OCR benchmarks are not representative.

## Recommended delivery sequence

1. Validate the interaction with this client and collect consented, labeled Kannada stroke data.
2. Train/evaluate a Kannada stroke-native recognizer and plug it into the adapter.
3. Add candidate-span correction and grapheme-safe editing.
4. Ship model/version telemetry without storing user content.
5. Add languages one at a time through the registry and release gates.
6. Package models, IME rules, and core assets for offline/PWA use.
