/* global Tesseract, jQuery */
(function () {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const canvas = $('#pad');
  const ctx = canvas.getContext('2d', { alpha: true });
  const frame = $('#canvas-frame');
  const guide = $('#guide');
  const widthInput = $('#pen-width');
  const statusText = $('#status');
  const statusDot = $('#status-dot');
  const strokeCount = $('#stroke-count');
  const output = $('#output');
  const confidence = $('#confidence');
  const language = $('#language');
  const candidates = $('#candidates');
  const candidateArea = $('#candidate-area');
  const virtualKeys = $('#virtual-keys');
  const imeLabel = $('#ime-label');
  const IME_PATH = 'https://cdn.jsdelivr.net/gh/wikimedia/jquery.ime@master/';
  const VIRTUAL_KEYS = ['a', 'i', 'u', 'e', 'o', 'k', 'g', 'c', 'j', 't', 'd', 'n', 'p', 'b', 'm', 'y', 'r', 'l', 'v', 's', 'h'];
  const state = { strokes: [], activeStroke: null, activePointer: null, cssWidth: 0, cssHeight: 0, recognitionTimer: 0, recognitionVersion: 0, worker: null, workerLanguage: null, workerPromise: null, ime: null, imeReady: false };

  function setStatus(message, mode = 'ready') {
    statusText.textContent = message;
    statusDot.className = `status-dot${mode === 'busy' ? ' busy' : mode === 'error' ? ' error' : ''}`;
  }

  function updateStrokeCount() {
    const count = state.strokes.length;
    strokeCount.textContent = `${count} stroke${count === 1 ? '' : 's'}`;
    guide.classList.toggle('hidden', count > 0);
  }

  function eventPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const pressure = event.pointerType === 'pen' && event.pressure ? event.pressure : 0.5;
    const baseWidth = Number(widthInput.value);
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)), pressure, width: baseWidth * (event.pointerType === 'pen' ? 0.58 + pressure * 0.84 : 1), time: event.timeStamp };
  }

  function drawStroke(context, stroke, width, height, widthScale = 1) {
    if (!stroke.length) return;
    context.save();
    context.strokeStyle = '#11131a';
    context.fillStyle = '#11131a';
    context.lineCap = 'round';
    context.lineJoin = 'round';
    if (stroke.length === 1) {
      const point = stroke[0];
      context.beginPath();
      context.arc(point.x * width, point.y * height, Math.max(1, point.width * widthScale / 2), 0, Math.PI * 2);
      context.fill();
      context.restore();
      return;
    }
    for (let index = 1; index < stroke.length; index += 1) {
      const a = stroke[index - 1];
      const b = stroke[index];
      context.lineWidth = Math.max(1, ((a.width + b.width) / 2) * widthScale);
      context.beginPath();
      context.moveTo(a.x * width, a.y * height);
      context.lineTo(b.x * width, b.y * height);
      context.stroke();
    }
    context.restore();
  }

  function redraw() {
    ctx.clearRect(0, 0, state.cssWidth, state.cssHeight);
    state.strokes.forEach((stroke) => drawStroke(ctx, stroke, state.cssWidth, state.cssHeight));
    if (state.activeStroke) drawStroke(ctx, state.activeStroke, state.cssWidth, state.cssHeight);
    updateStrokeCount();
  }

  function resizeCanvas() {
    const rect = frame.getBoundingClientRect();
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    state.cssWidth = rect.width;
    state.cssHeight = rect.height;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }

  function beginStroke(event) {
    if (state.activePointer !== null) return;
    event.preventDefault();
    state.activePointer = event.pointerId;
    state.activeStroke = [eventPoint(event)];
    canvas.setPointerCapture(event.pointerId);
    guide.classList.add('hidden');
    setStatus('Writing…');
  }

  function continueStroke(event) {
    if (event.pointerId !== state.activePointer || !state.activeStroke) return;
    event.preventDefault();
    const events = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event];
    events.forEach((sample) => state.activeStroke.push(eventPoint(sample)));
    redraw();
  }

  function endStroke(event) {
    if (event.pointerId !== state.activePointer || !state.activeStroke) return;
    event.preventDefault();
    if (event.type !== 'pointercancel') state.activeStroke.push(eventPoint(event));
    if (state.activeStroke.length) state.strokes.push(state.activeStroke);
    state.activeStroke = null;
    state.activePointer = null;
    redraw();
    setStatus('Stroke captured · recognition queued');
    scheduleRecognition();
  }

  function getBounds() {
    if (!state.strokes.length) return null;
    const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    state.strokes.forEach((stroke) => stroke.forEach((point) => {
      const x = point.x * state.cssWidth;
      const y = point.y * state.cssHeight;
      bounds.minX = Math.min(bounds.minX, x);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxY = Math.max(bounds.maxY, y);
    }));
    return bounds;
  }

  function renderRecognitionImage() {
    const bounds = getBounds();
    if (!bounds) return null;
    const sourceWidth = Math.max(0.035, bounds.maxX - bounds.minX);
    const sourceHeight = Math.max(0.05, bounds.maxY - bounds.minY);
    const padding = 50;
    const usableWidth = 1120;
    const usableHeight = 320;
    const scale = Math.min(usableWidth / sourceWidth, usableHeight / sourceHeight);
    const target = document.createElement('canvas');
    target.width = Math.ceil(sourceWidth * scale + padding * 2);
    target.height = Math.ceil(sourceHeight * scale + padding * 2);
    const targetCtx = target.getContext('2d');
    targetCtx.fillStyle = '#fff';
    targetCtx.fillRect(0, 0, target.width, target.height);
    targetCtx.save();
    targetCtx.translate(padding - bounds.minX * scale, padding - bounds.minY * scale);
    state.strokes.forEach((stroke) => drawStroke(targetCtx, stroke, state.cssWidth * scale, state.cssHeight * scale, scale));
    targetCtx.restore();
    return target;
  }

  function renderDownloadImage() {
    const target = document.createElement('canvas');
    const scale = 2;
    target.width = Math.round(state.cssWidth * scale);
    target.height = Math.round(state.cssHeight * scale);
    const targetCtx = target.getContext('2d');
    targetCtx.fillStyle = '#fff';
    targetCtx.fillRect(0, 0, target.width, target.height);
    state.strokes.forEach((stroke) => drawStroke(targetCtx, stroke, target.width, target.height, scale));
    return target;
  }

  async function getWorker(ocrLanguage) {
    if (state.worker && state.workerLanguage === ocrLanguage) return state.worker;
    if (state.workerPromise) await state.workerPromise;
    if (state.worker && state.workerLanguage !== ocrLanguage) { await state.worker.terminate(); state.worker = null; }
    if (!window.Tesseract) throw new Error('Recognition library is unavailable');
    state.workerLanguage = ocrLanguage;
    state.workerPromise = Tesseract.createWorker(ocrLanguage, 1, { logger(message) { if (message.status) setStatus(`${message.status}${message.progress ? ` ${Math.round(message.progress * 100)}%` : ''}`, 'busy'); } });
    try {
      state.worker = await state.workerPromise;
      await state.worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE, preserve_interword_spaces: '1' });
      return state.worker;
    } finally { state.workerPromise = null; }
  }

  function replaceSelection(text) {
    output.focus();
    const start = output.selectionStart ?? output.value.length;
    const end = output.selectionEnd ?? start;
    output.setRangeText(text, start, end, 'end');
    output.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function displayCandidates(data, recognizedText) {
    const choices = [recognizedText];
    (data.symbols || []).slice(0, 6).forEach((symbol) => (symbol.choices || []).slice(1, 3).forEach((choice) => { const text = (choice.text || '').trim(); if (text && !choices.includes(text)) choices.push(text); }));
    candidates.replaceChildren();
    choices.slice(0, 6).forEach((text) => { const button = document.createElement('button'); button.className = 'candidate'; button.type = 'button'; button.textContent = text; button.addEventListener('click', () => replaceSelection(text)); candidates.append(button); });
    candidateArea.hidden = choices.length < 2;
  }

  async function recognize({ manual = false } = {}) {
    if (!state.strokes.length) { setStatus('Write something first', 'error'); return; }
    window.clearTimeout(state.recognitionTimer);
    const version = ++state.recognitionVersion;
    const selectedOption = language.options[language.selectedIndex];
    setStatus('Preparing handwriting…', 'busy');
    confidence.textContent = manual ? 'Recognizing now…' : 'Recognizing the latest stroke…';
    try {
      const worker = await getWorker(selectedOption.dataset.ocr);
      const result = await worker.recognize(renderRecognitionImage());
      if (version !== state.recognitionVersion) return;
      const text = (result.data.text || '').replace(/\s+/g, ' ').trim();
      if (text) {
        output.value = text;
        output.dispatchEvent(new Event('input', { bubbles: true }));
        confidence.textContent = `${Math.round(result.data.confidence || 0)}% model confidence · edit or use the IME pad to correct`;
        displayCandidates(result.data, text);
        setStatus('Unicode text updated');
      } else {
        confidence.textContent = 'No text found. Write larger and keep letters near the blue baseline.';
        candidateArea.hidden = true;
        setStatus('No text recognized', 'error');
      }
    } catch (error) {
      console.error(error);
      if (version !== state.recognitionVersion) return;
      confidence.textContent = 'The browser could not load the selected OCR model. Your ink is safe; check the connection and retry.';
      setStatus('Recognizer unavailable', 'error');
    }
  }

  function scheduleRecognition() {
    window.clearTimeout(state.recognitionTimer);
    state.recognitionVersion += 1;
    state.recognitionTimer = window.setTimeout(() => recognize(), 650);
  }

  function backspaceSelection() {
    output.focus();
    const start = output.selectionStart ?? output.value.length;
    const end = output.selectionEnd ?? start;
    if (start !== end) output.setRangeText('', start, end, 'end');
    else if (start > 0) { const prior = Array.from(output.value.slice(0, start)); const deleteFrom = start - (prior.at(-1)?.length || 1); output.setRangeText('', deleteFrom, start, 'end'); }
    output.dispatchEvent(new Event('input', { bubbles: true }));
    if (state.ime) state.ime.context = '';
  }

  function updateImeContext(key) {
    const inputMethod = state.ime.inputmethod;
    state.ime.context += key;
    if (state.ime.context.length > inputMethod.contextLength) state.ime.context = state.ime.context.slice(-inputMethod.contextLength);
  }

  function applyVirtualImeKey(key) {
    output.focus();
    if (!state.imeReady || !state.ime?.inputmethod) { replaceSelection(key); return; }
    const inputMethod = state.ime.inputmethod;
    const input = state.ime.textEntry.getTextBeforeSelection(inputMethod.maxKeyLength);
    const replacement = state.ime.transliterate(input + key, state.ime.context, false);
    updateImeContext(key);
    if (replacement.noop) state.ime.textEntry.replaceTextAtSelection(0, key);
    else state.ime.textEntry.replaceTextAtSelection(input.length, replacement.output);
    output.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function buildVirtualKeyboard() {
    virtualKeys.replaceChildren();
    VIRTUAL_KEYS.forEach((key) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'virtual-key'; button.textContent = key; button.setAttribute('aria-label', `Type ${key} through the input method`); button.addEventListener('click', () => applyVirtualImeKey(key)); virtualKeys.append(button); });
  }

  async function configureIme(languageCode) {
    output.lang = languageCode;
    state.imeReady = false;
    imeLabel.textContent = 'Loading input method…';
    if (!window.jQuery?.fn?.ime) { imeLabel.textContent = 'IME unavailable · direct Unicode editing remains available'; return; }
    if (!state.ime) { jQuery(output).ime({ imePath: IME_PATH, showSelector: false }); state.ime = jQuery(output).data('ime'); }
    if (!state.ime.setLanguage(languageCode)) { imeLabel.textContent = 'No jQuery.IME rules for this language'; return; }
    const methods = state.ime.getInputMethods(languageCode);
    if (!methods.length) { imeLabel.textContent = 'Direct Unicode correction'; return; }
    const preferred = methods.find((method) => /transliteration|phonetic/i.test(method.name)) || methods[0];
    try {
      await state.ime.load(preferred.id);
      state.ime.setIM(preferred.id);
      state.ime.enable();
      state.ime.context = '';
      state.imeReady = true;
      imeLabel.textContent = `${preferred.name} · physical or on-screen keys`;
    } catch (error) { console.error(error); imeLabel.textContent = 'IME rules could not load · direct Unicode editing remains available'; }
  }

  let toastTimer = 0;
  function showToast(message) { const toast = $('#toast'); toast.textContent = message; toast.classList.add('visible'); window.clearTimeout(toastTimer); toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 1900); }

  canvas.addEventListener('pointerdown', beginStroke);
  canvas.addEventListener('pointermove', continueStroke);
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  new ResizeObserver(resizeCanvas).observe(frame);
  $('#undo').addEventListener('click', () => { state.strokes.pop(); state.recognitionVersion += 1; redraw(); if (state.strokes.length) scheduleRecognition(); else { output.value = ''; confidence.textContent = 'Recognition begins automatically after a stroke.'; candidateArea.hidden = true; setStatus('Ready to write'); } });
  $('#clear').addEventListener('click', () => { state.strokes = []; state.recognitionVersion += 1; window.clearTimeout(state.recognitionTimer); redraw(); output.value = ''; candidateArea.hidden = true; confidence.textContent = 'Recognition begins automatically after a stroke.'; setStatus('Canvas cleared'); });
  widthInput.addEventListener('input', redraw);
  $('#recognize').addEventListener('click', () => recognize({ manual: true }));
  language.addEventListener('change', async () => { state.recognitionVersion += 1; await configureIme(language.value); if (state.strokes.length) scheduleRecognition(); });
  $('#space-key').addEventListener('click', () => applyVirtualImeKey(' '));
  $('#backspace-key').addEventListener('click', backspaceSelection);
  $('#copy').addEventListener('click', async () => { const text = output.value.trim(); if (!text) return showToast('Nothing to copy yet'); try { await navigator.clipboard.writeText(text); } catch (_) { output.select(); document.execCommand('copy'); output.setSelectionRange(text.length, text.length); } showToast('Unicode text copied'); });
  $('#download').addEventListener('click', () => { if (!state.strokes.length) return showToast('Write something before saving'); const link = document.createElement('a'); link.download = `kaibaraha-sanchaya-${Date.now()}.png`; link.href = renderDownloadImage().toDataURL('image/png'); link.click(); });
  window.addEventListener('beforeunload', () => state.worker?.terminate());
  buildVirtualKeyboard();
  window.addEventListener('load', () => configureIme(language.value));
  updateStrokeCount();
}());
