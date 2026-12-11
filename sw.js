/* Ballet Pose Matcher: service worker (offline support).
 * Owner: Forge (wasm-expert) with Harbor (netlify-deployer).
 * - App files: network first (you always get the newest deploy), cache as fallback offline.
 * - OpenCV.js (~10 MB): cache first after the first successful download.
 * - Person model: the self-hosted MediaPipe files (vendor/mediapipe-tasks-vision-1.3.0/, ~15 MB) and
 *   Google's selfie_segmenter.tflite (~250 KB): cache first, stored on first use (not at install,
 *   so visitors who never analyse a photo do not download them).
 * "Reset app data" deletes these caches and unregisters this worker.
 */
const CACHE = 'ballet-poses-v10';  // bumped: person segmentation (MediaPipe) in shape.worker.js + js/pipeline.js, real-photo evaluation
const PERSON_MODEL_PREFIX = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/';
const APP_SHELL = [
  './', 'index.html', 'how-it-works.html', 'resources.html',
  'css/app.css', 'js/app.js',
  'fonts/cormorant-garamond-latin-500-normal.woff2', 'fonts/cormorant-garamond-latin-500-italic.woff2',
  'fonts/cormorant-garamond-latin-600-normal.woff2', 'fonts/cormorant-garamond-latin-600-italic.woff2',
  'fonts/jost-latin-300-normal.woff2', 'fonts/jost-latin-400-normal.woff2', 'fonts/jost-latin-500-normal.woff2',
  'js/db.js', 'js/pipeline.js', 'js/evaluate.js', 'shape.worker.js',
  'samples/ballet-a-la-seconde-reference.jpg', 'samples/ballet-a-la-seconde-attempt.jpg',
  'samples/ballet-arabesque-reference.jpg', 'samples/ballet-arabesque-attempt.jpg',
  'samples/ballet-arabesque-allongee-reference.jpg', 'samples/ballet-arabesque-allongee-attempt.jpg',
  'samples/ballet-attitude-reference.jpg', 'samples/ballet-attitude-attempt.jpg',
  'samples/ballet-attitude-devant-reference.jpg', 'samples/ballet-attitude-devant-attempt.jpg',
  'samples/ballet-cabriole-reference.jpg', 'samples/ballet-cabriole-attempt.jpg',
  'samples/ballet-cambre-reference.jpg', 'samples/ballet-cambre-attempt.jpg',
  'samples/ballet-developpe-devant-reference.jpg', 'samples/ballet-developpe-devant-attempt.jpg',
  'samples/ballet-ecarte-reference.jpg', 'samples/ballet-ecarte-attempt.jpg',
  'samples/ballet-fifth-en-haut-reference.jpg', 'samples/ballet-fifth-en-haut-attempt.jpg',
  'samples/ballet-first-bras-bas-reference.jpg', 'samples/ballet-first-bras-bas-attempt.jpg',
  'samples/ballet-fourth-croise-reference.jpg', 'samples/ballet-fourth-croise-attempt.jpg',
  'samples/ballet-grand-jete-reference.jpg', 'samples/ballet-grand-jete-attempt.jpg',
  'samples/ballet-grand-plie-first-reference.jpg', 'samples/ballet-grand-plie-first-attempt.jpg',
  'samples/ballet-pas-de-chat-reference.jpg', 'samples/ballet-pas-de-chat-attempt.jpg',
  'samples/ballet-penche-reference.jpg', 'samples/ballet-penche-attempt.jpg',
  'samples/ballet-port-de-bras-forward-reference.jpg', 'samples/ballet-port-de-bras-forward-attempt.jpg',
  'samples/ballet-retire-reference.jpg', 'samples/ballet-retire-attempt.jpg',
  'samples/ballet-reverence-reference.jpg', 'samples/ballet-reverence-attempt.jpg',
  'samples/ballet-second-plie-reference.jpg', 'samples/ballet-second-plie-attempt.jpg',
  'samples/ballet-sous-sus-reference.jpg', 'samples/ballet-sous-sus-attempt.jpg',
  'samples/ballet-tendu-derriere-reference.jpg', 'samples/ballet-tendu-derriere-attempt.jpg',
  'samples/ballet-tendu-devant-reference.jpg', 'samples/ballet-tendu-devant-attempt.jpg',
  'samples/ballet-tendu-seconde-reference.jpg', 'samples/ballet-tendu-seconde-attempt.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  const cacheFirst = url.pathname.endsWith('/opencv.js')
    || url.href.startsWith(PERSON_MODEL_PREFIX)
    || (url.origin === self.location.origin && url.pathname.includes('/vendor/mediapipe-tasks-vision-'));
  if (cacheFirst) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok) { const cache = await caches.open(CACHE); cache.put(req, res.clone()).catch(() => {}); }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
