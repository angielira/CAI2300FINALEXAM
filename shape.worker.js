/* Ballet Pose Matcher: the Web Worker.
 * Owner: Forge (wasm-expert). Pipeline by Iris (opencv-expert).
 *
 * Loads OpenCV.js (OpenCV compiled to WebAssembly) ONCE, then runs every analysis
 * off the main thread so the page never freezes. Always answers: every request
 * gets either a "result" or an "error" message, never silence.
 *
 * Person segmentation (first way to find the dancer): MediaPipe Tasks Vision's ImageSegmenter
 * with Google's selfie segmenter model, also in this worker. The library (classic-script build
 * and its WebAssembly) is self-hosted in vendor/; only the model file comes from Google's
 * storage. It loads lazily, on the first photo. If it cannot load or run (offline first visit,
 * blocked, no WebGL in workers) the pipeline falls back to the brightness path, labelled less
 * reliable. If it runs and sees no person, the answer is "no dancer found" (no fallback).
 * Photos never leave the device.
 */
'use strict';

// Official builds from docs.opencv.org. They embed the .wasm inside opencv.js,
// so no separate .wasm request is needed. To self-host instead, put a copy in
// vendor/opencv/opencv.js and add 'vendor/opencv/opencv.js' first in this list
// (see docs/04-netlify-deployment.md).
const OPENCV_URLS = [
  'https://docs.opencv.org/4.13.0/opencv.js',
  'https://docs.opencv.org/4.x/opencv.js',
];

importScripts('js/pipeline.js');

// MediaPipe Tasks Vision 1.3.0 (npm @mediapipe/tasks-vision, Apache-2.0), self-hosted.
const MEDIAPIPE_DIR = 'vendor/mediapipe-tasks-vision-1.3.0/';
// Google's selfie segmenter (float16, 256 x 256 input, ~250 KB). Cached by sw.js after the first download.
const PERSON_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const MODEL_WAIT_MS = 20000;   // a photo waits at most this long for the model, then uses brightness (load continues)

let segmenter = null;          // MediaPipe ImageSegmenter once loaded
let modelState = 'idle';       // idle | loading | ready | failed
let modelError = null;
let modelLoading = null;

let ready = false;
let loadedFrom = null;

function post(msg, transfer) { self.postMessage(msg, transfer || []); }

function waitForRuntime(mod) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const done = () => { clearInterval(poll); resolve(mod); };
    // Some builds expose a promise-like module, others call onRuntimeInitialized.
    if (mod && typeof mod.then === 'function' && !mod.Mat) {
      mod.then((m) => {
        if (m && typeof m.then === 'function') { try { delete m.then; } catch (e) { /* ignore */ } }
        mod = m; self.cv = m; done();
      });
    } else if (mod) {
      const prev = mod.onRuntimeInitialized;
      mod.onRuntimeInitialized = () => { if (prev) prev(); done(); };
    }
    const poll = setInterval(() => {
      if (self.cv && self.cv.Mat && self.cv.getBuildInformation) { mod = self.cv; done(); }
      else if (Date.now() - started > 120000) { clearInterval(poll); reject(new Error('OpenCV.js runtime did not start within 2 minutes')); }
    }, 100);
  });
}

async function loadOpenCV() {
  post({ type: 'status', state: 'loading' });
  let lastError = null;
  for (const url of OPENCV_URLS) {
    try {
      importScripts(url);                  // synchronous download + evaluate
      if (typeof self.cv !== 'undefined') { loadedFrom = url; break; }
    } catch (e) {
      lastError = e;                       // 404 or offline: try the next source
    }
  }
  if (typeof self.cv === 'undefined') {
    throw new Error('Could not download OpenCV.js' + (lastError ? ` (${lastError.message})` : ''));
  }
  await waitForRuntime(self.cv);
  const info = self.cv.getBuildInformation();
  const match = /General configuration for OpenCV ([^\s=]+)/.exec(info);
  ready = true;
  post({ type: 'status', state: 'ready', version: match ? match[1] : 'unknown', source: loadedFrom });
}

/** ImageBitmap -> ImageData, scaled so the long side is at most MAX_SIDE. */
function bitmapToImageData(bitmap) {
  const max = self.PosePipeline.MAX_SIDE;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();                          // free the bitmap's memory right away
  return ctx.getImageData(0, 0, w, h);
}

/** Load MediaPipe + the selfie segmenter once (lazily: on the first photo). Never throws. */
function loadPersonModel() {
  if (modelLoading) return modelLoading;
  modelState = 'loading';
  post({ type: 'status', state: 'model-loading' });
  const t0 = performance.now();
  modelLoading = (async () => {
    importScripts(MEDIAPIPE_DIR + 'vision_bundle.js');          // classic-script build: defines self.Vision
    const fileset = {
      wasmLoaderPath: new URL(MEDIAPIPE_DIR + 'vision_wasm_internal.js', self.location.href).href,
      wasmBinaryPath: new URL(MEDIAPIPE_DIR + 'vision_wasm_internal.wasm', self.location.href).href,
    };
    segmenter = await self.Vision.ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: PERSON_MODEL_URL, delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,      // person probability per pixel (thresholded in pipeline.js)
      outputCategoryMask: false,
    });
    modelState = 'ready';
    post({ type: 'status', state: 'model-ready', ms: Math.round(performance.now() - t0) });
  })().catch((err) => {
    modelState = 'failed';
    modelError = (err && err.message) || String(err);
    segmenter = null;
    post({ type: 'status', state: 'model-error', message: modelError });
  });
  return modelLoading;
}

/** The person model's answer for one photo: a probability mask, or the reason there is none. */
async function segmentPerson(imageData, options) {
  if (options.drawnSample) return { probabilities: null, status: 'drawn-sample', ms: null };   // the app's own drawings
  if (options.personModel === false) return { probabilities: null, status: 'off', ms: null };
  if (options.threshold != null) return { probabilities: null, status: 'manual-threshold', ms: null };
  if (modelState !== 'ready' && modelState !== 'failed') {
    const load = loadPersonModel();
    await Promise.race([load, new Promise((r) => setTimeout(r, MODEL_WAIT_MS))]);
  }
  if (modelState === 'failed') return { probabilities: null, status: 'unavailable', ms: null, error: modelError };
  if (modelState !== 'ready') return { probabilities: null, status: 'still-loading', ms: null };
  const t0 = performance.now();
  let result = null;
  try {
    result = segmenter.segment(imageData);
    const masks = result.confidenceMasks || [];
    if (!masks.length) return { probabilities: null, status: 'failed', ms: performance.now() - t0, error: 'no mask' };
    const m = masks[masks.length - 1];                   // the person class (the only, or the last, mask)
    if (m.width !== imageData.width || m.height !== imageData.height) {
      return { probabilities: null, status: 'failed', ms: performance.now() - t0, error: 'mask size differs from the photo' };
    }
    const probabilities = new Float32Array(m.getAsFloat32Array());   // copy: the mask is freed below
    return { probabilities, status: 'ok', ms: performance.now() - t0 };
  } catch (err) {
    return { probabilities: null, status: 'failed', ms: performance.now() - t0, error: (err && err.message) || String(err) };
  } finally {
    if (result && typeof result.close === 'function') result.close();   // frees MediaPipe's mask memory
  }
}

const loading = loadOpenCV().catch((err) => {
  post({ type: 'status', state: 'error', message: err.message });
});

self.onmessage = async (event) => {
  const msg = event.data || {};
  if (msg.type !== 'analyze') return;
  await loading;
  if (!ready) {
    if (msg.bitmap && msg.bitmap.close) msg.bitmap.close();   // nobody else will free it
    post({ type: 'error', id: msg.id, message: 'OpenCV.js is not loaded.' });
    return;
  }
  try {
    const imageData = bitmapToImageData(msg.bitmap);
    const options = msg.options || {};
    const segment = await segmentPerson(imageData, options);
    const result = self.PosePipeline.analyzeShape(imageData, options, msg.reference || null, msg.candidates || [], segment);
    result.modelState = modelState;
    result.opencvMs = result.ms;                       // OpenCV.js alone
    result.segmentMs = segment.ms == null ? 0 : segment.ms;   // person model alone (0 when not run)
    result.ms = result.opencvMs + result.segmentMs;    // the whole analysis, as reported everywhere
    const mem = self.PosePipeline.memory;
    result.matsAlive = mem.allocated - mem.freed;      // should always be 0
    result.matsFreedTotal = mem.freed;
    const transfer = result.ok ? [result.pixels.buffer, result.points.buffer] : [];
    post({ type: 'result', id: msg.id, result }, transfer);
  } catch (err) {
    // OpenCV.js throws C++ exceptions as a bare number (a pointer); turn it into text.
    let message = (err && err.message) || String(err);
    if (typeof err === 'number' && self.cv && typeof self.cv.exceptionFromPtr === 'function') {
      try { message = 'OpenCV: ' + self.cv.exceptionFromPtr(err).msg; } catch (e) { /* keep the number */ }
    }
    post({ type: 'error', id: msg.id, message });
  }
};
