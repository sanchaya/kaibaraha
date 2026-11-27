# ಕೈಬರಹ ಸಂಚಯ — Kaibaraha Sanchaya

Write with a stylus, finger, mouse or touchpad. Each word is recognised **as you write** and appears in the text box as editable Unicode. Fix anything with candidate chips, on-screen keys or jquery.ime (transliteration, KGP/Nudi, InScript). No installed Indic keyboard is needed.

For inscriptions, palm leaves and other source documents, add a local image beneath the pad, align it with pan, zoom, rotation, opacity and contrast controls, then trace the characters above it. The source image stays in the browser; only the new pen strokes enter the recognition pipeline.

Languages: Kannada, English, Hindi, Sanskrit, Marathi, Tamil, Telugu, Malayalam, Bengali, Gujarati, Punjabi, Odia and Urdu. To add one, add a row to `js/languages.js`.

## Run locally

```bash
python3 -m http.server 8080   # then open http://localhost:8080
node --test test/*.test.js    # unit tests
```

## Deploy

This is a static folder with no build step. Upload it to any static host, for example `kaibaraha.sanchaya.net` on GitHub Pages, Cloudflare Pages or Coolify. All settings are in the `KAIBARAHA_CONFIG` block in `index.html`:

| Key | Default | Meaning |
|---|---|---|
| `sanchayaEndpoint` | `null` | Your own recognizer, using the same JSON as Google. When set, it is preferred |
| `engineOrder` | sanchaya, native, google, tesseract | The order in which Auto mode tries recognizers |
| `debounceMs` | 250 | Pause after a stroke before live recognition starts |
| `autoCommitMs` | 1500 | Idle time before a word is accepted (0 = accept manually) |
| `autoSpace` | true | Add a space after each accepted word |

For the architecture, recognizer engines, wire protocol, privacy and roadmap, see **[docs/TECHNOLOGY.md](docs/TECHNOLOGY.md)**.

Branding (logo, colours, nav and footer) follows fonts.sanchaya.net. jquery.ime is © Wikimedia (MIT/GPL) and is vendored in `vendor/jquery.ime`.
