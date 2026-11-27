# ಕೈಬರಹ ಸಂಚಯ · Kaibaraha Sanchaya

A browser-based multilingual handwriting-to-Unicode workbench. People can write with a stylus, finger, trackpad, or mouse; recognition runs after each stroke; and the Unicode result can be corrected with jQuery.IME using either a physical keyboard or the built-in on-screen transliteration pad.

## Run locally

The recognition and IME libraries are loaded from a CDN, so serve the folder over HTTP:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080`.

## What the prototype includes

- Pressure-aware, high-DPI vector ink using Pointer Events and pointer capture
- Coalesced pointer samples for smoother pen strokes
- Automatic recognition 650 ms after the latest completed stroke
- Stale-result protection when a newer stroke arrives during recognition
- One reusable Tesseract worker per selected language
- Kannada, Hindi, Tamil, Telugu, Malayalam, Bangla, Gujarati, Punjabi, Odia, Marathi, and English selectors
- Editable Unicode output with jQuery.IME correction
- On-screen transliteration keys that call the selected jQuery.IME engine directly
- Undo, clear, Unicode copy, and high-resolution ink export
- Responsive layout, focus states, reduced-motion/transparency support, and live status announcements
- Local copies of the public Fonts Sanchaya logo and favicon for visual consistency

## Important accuracy note

Tesseract is an OCR engine, not an online handwriting recognizer. It makes this static prototype deployable and proves the ink → recognition → Unicode → IME correction loop, but it will not deliver production-grade freehand accuracy for every script. The app isolates recognition so a stroke-native model or API can replace the Tesseract adapter without rebuilding the writing experience.

See [TECHNOLOGY.md](TECHNOLOGY.md) for the production architecture, model contract, privacy model, and rollout plan.

## Third-party components

- Tesseract.js v5 and language data are loaded from jsDelivr.
- jQuery 3.7.1 and Wikimedia jQuery.IME are loaded from jsDelivr.
- Fonts Sanchaya brand assets were sourced from `fonts.sanchaya.net` for consistent Sanchaya project identity.

Pin and self-host these dependencies before production deployment. Review each dependency and asset license as part of release approval.
