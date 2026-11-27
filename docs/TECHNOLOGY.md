# Kaibaraha Sanchaya (ಕೈಬರಹ ಸಂಚಯ): how it works

Kaibaraha Sanchaya turns handwriting from a stylus, finger, mouse or touchpad into editable Unicode text, and keeps the text in sync while you write. You can fix mistakes without an installed Indic keyboard: pick one of the suggested candidates, use the on-screen edit keys, or type with jquery.ime.

It is a static site with no build step and no backend of its own. It can be hosted anywhere Sanchaya hosts static files.

---

## 1. Architecture

```
 Local source image ──► Reference layer (never sent)
                               │
 Pointer Events ──► Stroke store ──► Recognizer chain ──► Candidate ranker ──► Textarea (live range)
 (pen/touch/mouse)   [[x,y,t,p]]      on-device │ online │ OCR   native script first    ▲
                                                                                        │
                                       jquery.ime (transliteration / KGP / InScript) ───┘
```

| File | What it does |
|---|---|
| `index.html` | Markup, Sanchaya nav and footer, and the `KAIBARAHA_CONFIG` block, which holds all deployment settings |
| `css/app.css` | Styling. The design tokens are copied from fonts.sanchaya.net `css/main.css` (`#4361ee` primary, the same nav and footer, the same dark palette) |
| `js/core.js` | Pure helpers: ink conversion, candidate re-ranking, text-range replacement, bounding box. Unit-tested in Node |
| `js/languages.js` | One row per language. Each row gives the recognizer code, jquery.ime method, Tesseract model and Unicode-block regex |
| `js/recognizers.js` | Recognizer adapters behind one interface, plus the fallback chain |
| `js/app.js` | Pen capture, the live recognition loop, commit/candidate logic, edit keys and jquery.ime wiring |
| `vendor/` | Self-hosted jQuery 3.7.1 and wikimedia/jquery.ime (commit recorded in `vendor/jquery.ime/VERSION`), so a CDN outage cannot break keyboard corrections |

## 2. Input capture

- **Pointer Events** give one code path for mouse, touch, touchpad and stylus. `touch-action: none` on the pad stops the page from scrolling or zooming while you write.
- **`getCoalescedEvents()`** recovers the intermediate stylus samples that browsers merge between frames. This makes curves smoother, which matters for Kannada's loops and vowel signs (ಗುಣಿತಾಕ್ಷರ).
- Each point is stored as `{x, y, t, p}`: CSS pixels, milliseconds since the word began, and pen pressure. Pressure only changes how thick the line is drawn on screen. Recognizers get geometry and timing.
- The canvas is scaled for the device pixel ratio (DPR-aware), so lines stay sharp on retina screens and tablets.

### Tracing inscriptions and manuscripts

The optional reference layer accepts a local image through the browser's file picker and displays it under the transparent ink canvas. Trace and Pan are explicit modes: Trace sends Pointer Events to the stroke store, while Pan moves the reference image one-to-one with the pointer. Zoom, rotation, opacity and contrast are CSS transforms/filters and do not alter the original file.

The app creates a temporary `blob:` URL for the selected file and revokes it when the image is replaced or removed. The reference pixels are never merged into `renderInk()` and never enter a recognizer request. Online engines receive only the geometry and timing of the newly drawn strokes.

## 3. Online (stroke) recognition vs image OCR

The original proof of concept drew the canvas into an image and ran Tesseract on it. Tesseract is an OCR engine for **printed** text, so it does badly on freehand writing.

Kaibaraha sends the **stroke sequence** instead (the "ink"). Online handwriting recognizers use stroke order, direction and timing. These signals are lost in an image, and they are what tell apart similar Kannada shapes such as ಬ/ಒ, ಠ/೦ or ಪ/ಫ.

## 4. Recognizer adapters

Every adapter has this shape:

```js
{ id, label,
  available(lang)            → Promise<boolean>,
  recognize(strokes, opts)   → Promise<string[]>   // ranked candidates
}
// opts = { lang, width, height, signal (AbortSignal), image() → black-on-white canvas }
```

| id | Engine | Where it runs | Languages | Notes |
|---|---|---|---|---|
| `sanchaya` | Self-hosted model (future) | Sanchaya server | Whatever the model supports | Turned on by setting `sanchayaEndpoint`. It uses the same JSON as `google` (see §5) |
| `native` | W3C Handwriting Recognition API (`navigator.createHandwritingRecognizer`) | On the device; private | Depends on the browser/OS | Chrome on ChromeOS and Android today. Detected with `queryHandwritingRecognizer` |
| `google` | Google Input Tools handwriting endpoint | Online | About 100 languages, including kn, hi, ta, te, ml, mr, bn, gu, pa, or, ur | Takes strokes. Typical round trip is about 60–200 ms. CORS is open (`Access-Control-Allow-Origin: *`). **The endpoint is not officially documented and has no SLA. Treat it as replaceable.** |
| `tesseract` | Tesseract.js 5.1.1 OCR | In the browser, offline after the first model download | Any language with traineddata (`kan`, `hin`, …) | Last-resort fallback. The script loads lazily, and one worker per language is kept warm |

In **Auto** mode the app tries `engineOrder` (`sanchaya → native → google → tesseract`) and uses the first adapter that is available and answers. If the user picks an engine explicitly, only that engine runs, so errors stay visible.

Sanskrit uses the Hindi (Devanagari) recognizer (`hw: 'hi'`), because Google has no `sa` model. Keyboard corrections for Sanskrit still use the Sanskrit jquery.ime methods.

## 5. Wire protocol (for a self-hosted server)

Request: `POST`, `Content-Type: application/json`

```json
{
  "options": "enable_pre_space",
  "requests": [{
    "writing_guide": { "writing_area_width": 640, "writing_area_height": 360 },
    "ink": [ [[x1,x2,...],[y1,y2,...],[t1,t2,...]],  ...one array per stroke ],
    "language": "kn"
  }]
}
```

Response:

```json
["SUCCESS", [["<request-id>", ["ಕನ್ನಡ", "ಕನ್ನದ", "ಕಸ್ನಡ"], [], {}]]]
```

A Sanchaya-hosted recognizer only needs to speak this format. To switch, set `sanchayaEndpoint` in `index.html`. No UI code changes.

## 6. Live recognition loop

1. **Pen down on an empty pad.** The app opens a *pending range* at the caret in the textarea. If text is selected, the selection becomes the pending range, so you can overwrite a word by writing over it.
2. **Each pen up.** After `debounceMs` (250 ms) the full ink of the current word is recognised. The top candidate replaces the pending range immediately. This is the "write and see it appear" behaviour.
3. **Out-of-order replies.** Each request carries a sequence number and an `AbortController`. A newer stroke cancels the older request, so a slow reply can never overwrite a newer result.
4. **Commit.** A word is committed after `autoCommitMs` of idle time, or when you tap ✓, Space or ↵. Commit waits for any recognition still running. It does not commit if you started a new stroke in the meantime. After commit the pad clears, a space is added (`autoSpace`), and the caret moves forward.
5. **Candidates.** Results are de-duplicated. Results in the language's Unicode block are moved to the front, because Google's Kannada model also returns Latin letters and digits (`0`, `O`). Tapping a chip replaces the pending word. You can also replace the **last committed** word: its range is remembered until you edit the text yourself.
6. **Manual edits win.** As soon as you type, paste or use jquery.ime in the textarea, live tracking stops. Recognition never overwrites text you typed.

## 7. Keyboard-free correction

- **Candidate chips.** Alternatives for the current word or the last word.
- **On-screen keys.** ⌫ deletes one Unicode code point at a time, so a stray ಾ or ್ can be removed without retyping the akshara. ⌫ undoes a stroke while you are still writing. The Space, ↵ and ✓ keys are large touch targets.
- **jquery.ime** (Wikimedia, MIT/GPL). It runs inside the textarea and gives transliteration (`kannaDa` → ಕನ್ನಡ), KGP/Nudi, InScript and more than 200 other input methods. The app selects the right language automatically when you change the handwriting language, and remembers your preferred method for each language. <kbd>Ctrl</kbd>+<kbd>M</kbd> toggles it on and off.

## 8. Adding a language

Add one row to `js/languages.js`:

```js
{ code: 'si', name: 'සිංහල', en: 'Sinhala', ime: 'si-wijesekara', tess: 'sin', script: /[඀-෿]/ }
```

Check that the recognizer accepts the code (`hw`, if it differs from `code`) and that `vendor/jquery.ime/rules/<code>/` contains the IME file.

## 9. Privacy

- `native` and `tesseract` keep the ink on the device.
- `google` sends stroke coordinates, but no text and no identifiers, to Google. The UI shows which engine answered.
- A locally selected manuscript/reference image never leaves the browser and is excluded from both stroke requests and the OCR fallback image.
- To keep everything on Sanchaya infrastructure, set `sanchayaEndpoint` and remove `google` from `engineOrder`.

## 10. Roadmap toward a Sanchaya-owned recognizer

1. **Collect consented ink.** Use an opt-in "contribute this word" button that saves the strokes together with the corrected Unicode. This gives aligned training pairs for free, in the same spirit as the dani.sanchaya.net voice crowdsourcing.
2. **Train a model.** Train an online-handwriting model, such as an LSTM/Transformer with CTC over Bézier-resampled strokes, on Kannada first. Public seed data includes the HP Labs India isolated Kannada/Tamil/Telugu character sets.
3. **Serve it.** Put the model behind the §5 protocol, either on Coolify or in the browser through ONNX Runtime Web as a new `onnx` adapter.

## 11. Testing

- `node --test test/*.test.js` runs unit tests for ink conversion, re-ranking and range replacement.
- These were checked end-to-end in headless Chromium: a drawn shape returned Kannada candidates (೦ ranked first) in about 60–200 ms, auto-commit added a space, picking a different candidate after commit worked, the edit keys worked, and jquery.ime transliteration turned `kannaDa` into ಕನ್ನಡ. The layout had no horizontal scroll at 390 px width.
