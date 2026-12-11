/* Ballet Pose Matcher: the OpenCV.js vision pipeline.
 * Owner: Iris (opencv-expert). Reviewed by Forge (wasm-expert) for memory safety.
 *
 * Runs inside shape.worker.js (a Web Worker). Every cv.Mat / cv.MatVector that is
 * created here is registered with `track()` and freed in a `finally` block, so a
 * failed or successful run never leaks WebAssembly memory.
 *
 * Mirrors tests/pipeline_check.py step for step (same functions, same numbers).
 * Finding the dancer, two ways:
 *   A. person model (first choice): the worker runs MediaPipe's selfie segmenter and passes its
 *      person-probability mask in; here it is thresholded at PERSON_THRESHOLD, cleaned with the same
 *      morphology, and the biggest blob is kept (selectFromPersonMask). If that blob is smaller than
 *      PERSON_MIN of the frame, the model saw no person: the answer is "no dancer found" (reason
 *      'no-person'). It does NOT fall back to brightness, which would outline the TV or a chair.
 *   B. brightness (fallback, less reliable): only when the model could not load or run, or the user
 *      chose it (model switched off, manual threshold), and for the app's own drawn sample photos:
 *      0 median denoise · 1 Otsu threshold · 2 polarity · 3 morphology ·
 *      4 connected components, pick the person · 5 split her from furniture she touches (second Otsu).
 * Then for both: 6 measure · 7 compare · 8 draw.
 */
/* global cv */
'use strict';

const MAX_SIDE = 800;               // cap the photo size (Forge + Iris agreed: memory and speed)
const NORM = 160;                   // normalised comparison canvas (same as tests/pipeline_check.py)
const DILATE = 9;                   // tolerance for small limb differences (~6 % of body height)
const OVERLAP_ZERO = 0.35;          // overlap that scores 0 %
const OVERLAP_FULL = 0.90;          // overlap that scores 100 %
const OVERLAY_RGBA = [232, 87, 126, 255];  // ballet-rose outline
const HULL_RGBA = [150, 120, 255, 255];    // lilac convex hull
const MEDIAN = 5;                   // median-filter aperture: edge-preserving denoise, removes salt-and-pepper
const SPECK = 0.002;                // connected components below 0.2 % of the frame are noise
const TOUCH_PENALTY = 0.25;         // a component touching the left, right or top edge is probably furniture
const SPLIT_GAP = 30;               // a merged component is split only if its two gray classes differ by >= 30
const PERSON_THRESHOLD = 0.5;       // person-model mask: a pixel is "person" when its probability is >= 0.5
const PERSON_MIN = 0.01;            // a person-model blob under 1 % of the frame (the smallest shape the app
                                    // accepts anyway) means "no person found": the answer is "no dancer found"

/** Leak counter, reported back to the page so QA can prove "0 Mats alive". */
const memory = { allocated: 0, freed: 0 };

function makeTracker() {
  const list = [];
  return {
    track(m) { list.push(m); memory.allocated++; return m; },
    freeAll() {
      for (const m of list) {
        try { if (m && !m.isDeleted()) { m.delete(); memory.freed++; } } catch (e) { /* already gone */ }
      }
      list.length = 0;
    },
  };
}

function constant(name, fallback) {
  return typeof cv[name] === 'number' ? cv[name] : fallback;
}

/**
 * Turn the aligned-silhouette overlap into a friendly 0-100 score (same as the Python check).
 * matchShapes (Hu moments) is still measured and reported, but not scored: on thin-limbed
 * ballet poses its higher-order Hu terms flip sign between near-identical shapes.
 */
function scoreShapes(overlapRatio, attempt, reference) {
  const shape = Math.min(100, Math.max(0, (overlapRatio - OVERLAP_ZERO) / (OVERLAP_FULL - OVERLAP_ZERO) * 100));
  const aspect = Math.exp(-Math.abs(Math.log(attempt.aspect / reference.aspect)) / 0.35) * 100;
  const solidity = Math.max(0, 1 - Math.abs(attempt.solidity - reference.solidity) / 0.3) * 100;
  return {
    total: Math.round(0.6 * shape + 0.25 * aspect + 0.15 * solidity),
    parts: { shape: Math.round(shape), proportions: Math.round(aspect), openness: Math.round(solidity) },
  };
}

/**
 * Scale a contour to the same height, align its top edge and its centroid, and fill it
 * on a NORM x NORM canvas, slightly dilated. Returns a tracked 8-bit mask.
 */
function normalizedMask(contourMat, t) {
  const r = cv.boundingRect(contourMat);
  const m = cv.moments(contourMat, false);
  const cx = m.m10 / m.m00;
  const s = (NORM * 0.9) / r.height;
  const src = contourMat.data32S;
  const pts = new Array(src.length);
  for (let i = 0; i < src.length; i += 2) {
    pts[i] = Math.round((src[i] - cx) * s + NORM / 2);
    pts[i + 1] = Math.round((src[i + 1] - r.y) * s + NORM * 0.05);
  }
  const scaled = t.track(cv.matFromArray(src.length / 2, 1, cv.CV_32SC2, pts));
  const vec = t.track(new cv.MatVector());
  vec.push_back(scaled);
  const mask = t.track(cv.Mat.zeros(NORM, NORM, cv.CV_8UC1));
  const noHierarchy = t.track(new cv.Mat());
  cv.drawContours(mask, vec, 0, new cv.Scalar(255, 255, 255, 255), -1, cv.LINE_8, noHierarchy, 0);   // -1 = filled
  const kernel = t.track(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(DILATE, DILATE)));
  const out = t.track(new cv.Mat());
  cv.dilate(mask, out, kernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue());
  return out;
}

/** Intersection over union of two aligned silhouettes, 0..1. */
function silhouetteOverlap(a, b, t) {
  const ma = normalizedMask(a, t), mb = normalizedMask(b, t);
  const inter = t.track(new cv.Mat()), union = t.track(new cv.Mat());
  cv.bitwise_and(ma, mb, inter);
  cv.bitwise_or(ma, mb, union);
  return cv.countNonZero(inter) / Math.max(1, cv.countNonZero(union));
}

/** True when most of the frame border is white, i.e. the wall came out as foreground. */
function borderIsWhite(bin) {
  const { rows, cols } = bin;
  const d = bin.data;
  let white = 0, total = 0;
  for (let x = 0; x < cols; x++) { white += d[x] > 127; white += d[(rows - 1) * cols + x] > 127; total += 2; }
  for (let y = 0; y < rows; y++) { white += d[y * cols] > 127; white += d[y * cols + cols - 1] > 127; total += 2; }
  return white / total > 0.5;
}

/** Largest external contour of a binary image. Returns a tracked Mat or null. */
function largestContour(bin, t) {
  const contours = t.track(new cv.MatVector());
  const hierarchy = t.track(new cv.Mat());
  cv.findContours(bin, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
  let best = null, bestArea = 0;
  for (let i = 0; i < contours.size(); i++) {
    const c = t.track(contours.get(i));          // get() returns a NEW Mat: it must be freed too
    const a = cv.contourArea(c, false);
    if (a > bestArea) { bestArea = a; best = c; }
  }
  return { contour: best, area: bestArea };
}

/** Otsu's cut computed only on the gray values under `mask` (same loop as otsu_masked in Python). */
function otsuMasked(gray, mask) {
  const hist = new Float64Array(256);
  const g = gray.data, m = mask.data;
  for (let i = 0; i < m.length; i++) if (m[i]) hist[g[i]]++;
  let total = 0, sumAll = 0;
  for (let v = 0; v < 256; v++) { total += hist[v]; sumAll += v * hist[v]; }
  let w0 = 0, s0 = 0, best = null, bestVar = -1;
  for (let v = 0; v < 256; v++) {
    w0 += hist[v]; s0 += v * hist[v];
    const w1 = total - w0;
    if (w0 === 0 || w1 === 0) continue;
    const m0 = s0 / w0, m1 = (sumAll - s0) / w1;
    const between = w0 * w1 * (m0 - m1) * (m0 - m1);
    if (between > bestVar) { bestVar = between; best = { t: v, m0, m1 }; }
  }
  return best;
}

/**
 * Score every connected component as "the dancer": big, central, and not touching the left,
 * right or top edge of the frame (furniture and door frames do; her feet may touch the bottom).
 * Components smaller than SPECK of the frame are dropped as noise. Best first.
 */
function components(bin, t) {
  const W = bin.cols, H = bin.rows;
  const labels = t.track(new cv.Mat()), stats = t.track(new cv.Mat()), cents = t.track(new cv.Mat());
  const n = cv.connectedComponentsWithStats(bin, labels, stats, cents, 8, cv.CV_32S);
  const s = stats.data32S, c = cents.data64F, cols = stats.cols;
  const minArea = SPECK * W * H;
  const comps = [];
  for (let i = 1; i < n; i++) {
    const x = s[i * cols], y = s[i * cols + 1], w = s[i * cols + 2], area = s[i * cols + 4];
    if (area < minArea) continue;
    const touches = x === 0 || y === 0 || x + w === W;
    const centre = 1 - 0.5 * Math.abs(c[i * 2] - W / 2) / (W / 2);
    comps.push({ label: i, area, touches, score: area * centre * (touches ? TOUCH_PENALTY : 1) });
  }
  comps.sort((a, b) => b.score - a.score);
  return { labels, comps };
}

/** 255 where `labels` equals `label`, else 0. Returns a tracked 8-bit Mat. */
function labelMask(labels, label, t) {
  const out = t.track(new cv.Mat(labels.rows, labels.cols, cv.CV_8UC1));
  const l = labels.data32S, o = out.data;           // read views after allocating (Wasm memory may grow)
  for (let i = 0; i < o.length; i++) o[i] = l[i] === label ? 255 : 0;
  return out;
}

/**
 * Steps 4-5: keep only the person. Pick the most dancer-like component; if it still touches the
 * frame edge it is probably joined to furniture, so split it with a second Otsu cut on the gray
 * values inside it (a two-level threshold), and keep the best piece that no longer touches the edge.
 */
function selectPerson(bin, gray, kernel, t) {
  const { labels, comps } = components(bin, t);
  if (!comps.length) return null;
  const best = comps[0];
  let mask = labelMask(labels, best.label, t);
  const info = { components: comps.length, touchedEdge: best.touches, split: 'not-needed', gap: null };
  if (best.touches) {
    const o = otsuMasked(gray, mask);
    info.gap = o ? Math.round(Math.abs(o.m0 - o.m1)) : null;
    info.split = 'gap-too-small';
    if (o && Math.abs(o.m0 - o.m1) >= SPLIT_GAP) {
      info.split = 'no-free-piece';
      let pick = null;
      for (const darkSide of [true, false]) {          // both classes: no guess about which one is her
        const part = t.track(new cv.Mat(bin.rows, bin.cols, cv.CV_8UC1));
        const g = gray.data, m = mask.data, p = part.data;
        for (let i = 0; i < p.length; i++) p[i] = (m[i] && ((g[i] <= o.t) === darkSide)) ? 255 : 0;
        const opened = t.track(new cv.Mat());
        cv.morphologyEx(part, opened, cv.MORPH_OPEN, kernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue());
        const r = components(opened, t);
        if (r.comps.length && !r.comps[0].touches && (!pick || r.comps[0].score > pick.c.score)) pick = { c: r.comps[0], labels: r.labels };
      }
      if (pick) { mask = labelMask(pick.labels, pick.c.label, t); info.split = 'split'; }
    }
  }
  return { mask, info };
}

/**
 * Path A: the dancer from the person model's probability mask (Float32Array, one value per pixel,
 * same size as the photo). Threshold at PERSON_THRESHOLD, close + open with the clean-up kernel,
 * drop specks, keep the biggest blob. Returns null when no blob reaches PERSON_MIN of the frame.
 * Same steps as person_mask_select() in tests/pipeline_check.py.
 */
function selectFromPersonMask(prob, rows, cols, kernel, t) {
  if (!prob || prob.length !== rows * cols) return { mask: null, area: 0, components: 0 };
  const bin = t.track(new cv.Mat(rows, cols, cv.CV_8UC1));
  const b = bin.data;
  for (let i = 0; i < b.length; i++) b[i] = prob[i] >= PERSON_THRESHOLD ? 255 : 0;
  const anchor = new cv.Point(-1, -1);
  const closed = t.track(new cv.Mat());
  cv.morphologyEx(bin, closed, cv.MORPH_CLOSE, kernel, anchor, 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue());
  const clean = t.track(new cv.Mat());
  cv.morphologyEx(closed, clean, cv.MORPH_OPEN, kernel, anchor, 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue());
  const { labels, comps } = components(clean, t);
  if (!comps.length) return { mask: null, area: 0, components: 0 };
  const best = comps.reduce((a, c) => (c.area > a.area ? c : a));   // the biggest person blob, wherever it is
  const area = best.area / (rows * cols);
  if (area < PERSON_MIN) return { mask: null, area, components: comps.length };
  return { mask: labelMask(labels, best.label, t), area, components: comps.length, touches: best.touches };
}

/** Optional: refine the silhouette with GrabCut, seeded from the threshold mask. */
function grabCutRefine(src, bin, rect, t) {
  const rgb = t.track(new cv.Mat());
  cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
  const mask = t.track(new cv.Mat(bin.rows, bin.cols, cv.CV_8UC1));
  const GC_BGD = 0, GC_PR_BGD = 2, GC_PR_FGD = 3;
  const m = mask.data, b = bin.data, cols = bin.cols;
  for (let y = 0; y < bin.rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const inside = x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
      m[i] = !inside ? GC_BGD : (b[i] > 127 ? GC_PR_FGD : GC_PR_BGD);
    }
  }
  const bgd = t.track(new cv.Mat());
  const fgd = t.track(new cv.Mat());
  cv.grabCut(rgb, mask, rect, bgd, fgd, 2, constant('GC_INIT_WITH_MASK', 1));
  const out = t.track(new cv.Mat(bin.rows, bin.cols, cv.CV_8UC1));
  // Re-read both views: grabCut and the new Mat may grow Wasm memory, which detaches `m`.
  const gm = mask.data, o = out.data;
  for (let i = 0; i < gm.length; i++) o[i] = (gm[i] === 1 || gm[i] === 3) ? 255 : 0;
  return out;
}

/**
 * Analyze one photo.
 * @param {ImageData} imageData  RGBA pixels, already scaled to MAX_SIDE by the worker
 * @param {{cleanup:number, threshold:(number|null), grabcut:boolean}} opts
 * @param {null|{points:Int32Array, aspect:number, solidity:number}} reference
 * @param {Array<{id:string, name:string, points:Int32Array, aspect:number, solidity:number}>} [candidates]
 *        library poses to rank the photo against (pose recognition)
 * @param {{probabilities:(Float32Array|null), status:string, ms:(number|null), error:(string|undefined)}} [segment]
 *        the person model's answer from the worker: `probabilities` is the person mask (or null), `status`
 *        says why it is missing ('off', 'manual-threshold', 'drawn-sample', 'unavailable', 'still-loading',
 *        'failed'); with no probabilities the brightness path runs
 */
function analyzeShape(imageData, opts, reference, candidates, segment) {
  const t0 = performance.now();
  const t = makeTracker();
  try {
    const src = t.track(cv.matFromImageData(imageData));
    const gray = t.track(new cv.Mat());
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    // 0. Denoise with a median filter: keeps the dancer's edges sharp and removes salt-and-pepper specks.
    //    (Also used by the brightness path's second Otsu split.)
    const blur = t.track(new cv.Mat());
    cv.medianBlur(gray, blur, MEDIAN);
    // The clean-up kernel, shared by both paths (3. below and the person-model mask).
    const k = Math.max(3, Math.round(Math.max(src.rows, src.cols) * 0.004 * opts.cleanup) | 1);
    const kernel = t.track(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(k, k)));
    const anchor = new cv.Point(-1, -1);

    const seg = segment || { probabilities: null, status: 'off', ms: null };
    const segmentation = { path: 'brightness', reason: seg.status || 'off', personArea: null, modelMs: seg.ms == null ? null : Math.round(seg.ms) };
    if (seg.error) segmentation.error = String(seg.error).slice(0, 200);
    let clean = null, person = null, thresholdUsed = null;

    // A. Person model first: her mask straight from the segmenter, cleaned and reduced to one blob.
    if (seg.probabilities) {
      const p = selectFromPersonMask(seg.probabilities, src.rows, src.cols, kernel, t);
      segmentation.path = 'person model';
      segmentation.personArea = Math.round(p.area * 1000) / 1000;
      if (!p.mask) {
        // The model ran and saw no person (big enough). Do not fall back to brightness: in a real room
        // that outlines the TV or a chair. The honest answer is "no dancer found".
        segmentation.reason = 'no-person';
        return { ok: false, reason: 'no-person', ms: performance.now() - t0, thresholdUsed, segmentation };
      }
      clean = p.mask;
      segmentation.reason = 'person found';
      person = { info: { components: p.components, touchedEdge: !!p.touches, split: 'person-model', gap: null } };
    }

    // B. Brightness fallback (less reliable): the OpenCV-only path, unchanged. Runs only without a
    //    person mask: model not loaded / failed, switched off, manual threshold, or a drawn sample.
    if (!clean) {
      // 1. Threshold: Otsu picks the cut automatically, or the user sets it with the slider.
      const bin = t.track(new cv.Mat());
      if (opts.threshold == null) {
        const otsu = cv.threshold(blur, bin, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
        thresholdUsed = typeof otsu === 'number' ? otsu : null;     // Otsu's chosen cut, if reported
      } else {
        cv.threshold(blur, bin, opts.threshold, 255, cv.THRESH_BINARY);
        thresholdUsed = opts.threshold;
      }
      // 2. Polarity: the dancer must be white. The frame border is mostly wall.
      if (borderIsWhite(bin)) cv.bitwise_not(bin, bin);

      // 3. Clean up: close small gaps, remove specks.
      const closed = t.track(new cv.Mat());
      cv.morphologyEx(bin, closed, cv.MORPH_CLOSE, kernel, anchor, 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue());
      clean = t.track(new cv.Mat());
      cv.morphologyEx(closed, clean, cv.MORPH_OPEN, kernel, anchor, 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue());

      // 4-5. Keep only the person: drop specks, score every connected component, and split her
      //      from furniture she touches (see selectPerson). `clean` becomes her mask alone.
      person = selectPerson(clean, blur, kernel, t);
      if (!person) return { ok: false, reason: 'no-shape', ms: performance.now() - t0, thresholdUsed, segmentation };
      clean = person.mask;
    }
    let found = largestContour(t.track(clean.clone()), t);
    const minArea = 0.01 * clean.rows * clean.cols;
    if (!found.contour || found.area < minArea) {
      return { ok: false, reason: 'no-shape', ms: performance.now() - t0, thresholdUsed, segmentation };
    }

    // 5b. Optional GrabCut refinement around the found shape (seeded from her mask only).
    if (opts.grabcut) {
      const r = cv.boundingRect(found.contour);
      const padX = Math.round(r.width * 0.08), padY = Math.round(r.height * 0.08);
      const x = Math.max(1, r.x - padX), y = Math.max(1, r.y - padY);
      const rect = new cv.Rect(x, y,
        Math.min(clean.cols - x - 1, r.width + 2 * padX), Math.min(clean.rows - y - 1, r.height + 2 * padY));
      clean = grabCutRefine(src, clean, rect, t);
      found = largestContour(t.track(clean.clone()), t);
      if (!found.contour || found.area < minArea) {
        return { ok: false, reason: 'no-shape', ms: performance.now() - t0, thresholdUsed, segmentation };
      }
    }

    // 6. Simplify a little (smaller to store, same shape), then measure.
    const contour = t.track(new cv.Mat());
    cv.approxPolyDP(found.contour, contour, 0.001 * cv.arcLength(found.contour, true), true);
    const rect = cv.boundingRect(contour);
    const hull = t.track(new cv.Mat());
    cv.convexHull(contour, hull, false, true);
    const area = cv.contourArea(contour, false);
    const hullArea = Math.max(1, cv.contourArea(hull, false));
    const metrics = {
      area: Math.round(area),
      width: rect.width, height: rect.height,
      aspect: rect.height / rect.width,             // tall & narrow > 1, low & wide < 1
      solidity: area / hullArea,                    // low = limbs spread out, high = compact
      extent: area / (rect.width * rect.height),
      frameCoverage: (rect.width * rect.height) / (clean.rows * clean.cols),
      thresholdUsed: thresholdUsed == null ? null : Math.round(thresholdUsed),
      points: contour.rows,
      person: person.info,                          // how the person was selected (shown in the evaluation)
      segmentation,                                 // which path found her: 'person model' or 'brightness', and why
    };

    // 7. Compare with the reference shape: aligned-silhouette overlap (scored) + Hu moments (reported).
    let score = null;
    if (reference && reference.points && reference.points.length >= 6) {
      const ref = t.track(cv.matFromArray(reference.points.length / 2, 1, cv.CV_32SC2, Array.from(reference.points)));
      const overlapRatio = silhouetteOverlap(contour, ref, t);
      const distance = cv.matchShapes(contour, ref, constant('CONTOURS_MATCH_I2', 2), 0);
      score = { distance, overlap: overlapRatio, ...scoreShapes(overlapRatio, metrics, reference) };
    }

    // 7b. Pose recognition: score the same outline against every pose in the library, best first.
    const ranking = [];
    for (const c of (candidates || [])) {
      if (!c.points || c.points.length < 6) continue;
      const cm = t.track(cv.matFromArray(c.points.length / 2, 1, cv.CV_32SC2, Array.from(c.points)));
      const s = scoreShapes(silhouetteOverlap(contour, cm, t), metrics, c);
      ranking.push({ id: c.id, name: c.name, total: s.total });
    }
    ranking.sort((a, b) => b.total - a.total);

    // 8. Draw the result: tinted silhouette, lilac hull, rose outline.
    const out = t.track(src.clone());
    const od = out.data, md = clean.data;
    for (let i = 0, p = 0; i < md.length; i++, p += 4) {
      if (md[i] > 127) {
        od[p] = (od[p] * 0.55 + 232 * 0.45) | 0;
        od[p + 1] = (od[p + 1] * 0.55 + 87 * 0.45) | 0;
        od[p + 2] = (od[p + 2] * 0.55 + 126 * 0.45) | 0;
      }
    }
    const vec = t.track(new cv.MatVector());
    vec.push_back(contour);
    vec.push_back(hull);
    const noHierarchy = t.track(new cv.Mat());
    const thick = Math.max(2, Math.round(Math.max(out.cols, out.rows) / 260));
    cv.drawContours(out, vec, 1, new cv.Scalar(...HULL_RGBA), Math.max(1, thick - 1), cv.LINE_AA, noHierarchy, 0);
    cv.drawContours(out, vec, 0, new cv.Scalar(...OVERLAY_RGBA), thick, cv.LINE_AA, noHierarchy, 0);

    return {
      ok: true,
      width: out.cols,
      height: out.rows,
      pixels: new Uint8ClampedArray(out.data),       // copy out of Wasm memory before freeing
      points: new Int32Array(contour.data32S),       // x0,y0,x1,y1,... for storage and matching
      metrics,
      score,
      ranking,
      ms: performance.now() - t0,
    };
  } finally {
    t.freeAll();                                    // the one rule: free every Mat, always
  }
}

if (typeof self !== 'undefined') {
  self.PosePipeline = { analyzeShape, scoreShapes, memory, MAX_SIDE, PERSON_THRESHOLD, PERSON_MIN };
}
