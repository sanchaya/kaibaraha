/*
 * Supported languages. Add a row to add a language — nothing else needs to change.
 *   code   – UI / jquery.ime language code
 *   hw     – handwriting-recognizer language code (defaults to `code`)
 *   ime    – default jquery.ime input method for keyboard corrections (null = system keyboard)
 *   tess   – Tesseract traineddata name for the offline fallback
 *   script – regex for the language's Unicode block, used to rank native-script candidates first
 */
window.KAIBARAHA_LANGS = [
  { code: 'kn', name: 'ಕನ್ನಡ', en: 'Kannada', ime: 'kn-transliteration', tess: 'kan', script: /[ಀ-೿]/, samples: ['ಕನ್ನಡ', 'ಸಂಚಯ', 'ನಮಸ್ಕಾರ', 'ಕರ್ನಾಟಕ'] },
  { code: 'en', name: 'English', en: 'English', ime: null, tess: 'eng', script: null, samples: ['hello', 'Sanchaya'] },
  { code: 'hi', name: 'हिन्दी', en: 'Hindi', ime: 'hi-transliteration', tess: 'hin', script: /[ऀ-ॿ]/, samples: ['नमस्ते', 'भारत'] },
  { code: 'sa', hw: 'hi', name: 'संस्कृतम्', en: 'Sanskrit', ime: 'sa-transliteration', tess: 'san', script: /[ऀ-ॿ]/, samples: ['संस्कृतम्'] },
  { code: 'mr', name: 'मराठी', en: 'Marathi', ime: 'mr-transliteration', tess: 'mar', script: /[ऀ-ॿ]/, samples: ['महाराष्ट्र'] },
  { code: 'ta', name: 'தமிழ்', en: 'Tamil', ime: 'ta-transliteration', tess: 'tam', script: /[஀-௿]/, samples: ['தமிழ்', 'வணக்கம்'] },
  { code: 'te', name: 'తెలుగు', en: 'Telugu', ime: 'te-transliteration', tess: 'tel', script: /[ఀ-౿]/, samples: ['తెలుగు'] },
  { code: 'ml', name: 'മലയാളം', en: 'Malayalam', ime: 'ml-transliteration', tess: 'mal', script: /[ഀ-ൿ]/, samples: ['മലയാളം'] },
  { code: 'bn', name: 'বাংলা', en: 'Bengali', ime: 'bn-avro', tess: 'ben', script: /[ঀ-৿]/, samples: ['বাংলা'] },
  { code: 'gu', name: 'ગુજરાતી', en: 'Gujarati', ime: 'gu-transliteration', tess: 'guj', script: /[઀-૿]/, samples: ['ગુજરાતી'] },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', en: 'Punjabi', ime: 'pa-transliteration', tess: 'pan', script: /[਀-੿]/, samples: ['ਪੰਜਾਬੀ'] },
  { code: 'or', name: 'ଓଡ଼ିଆ', en: 'Odia', ime: 'or-transliteration', tess: 'ori', script: /[଀-୿]/, samples: ['ଓଡ଼ିଆ'] },
  { code: 'ur', name: 'اردو', en: 'Urdu', ime: 'ur-transliteration', tess: 'urd', script: /[؀-ۿ]/, dir: 'rtl', samples: ['اردو'] }
];
