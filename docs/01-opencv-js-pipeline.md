# 01 · OpenCV.js: the vision pipeline

**Question:** which OpenCV.js functions does a Ballet Pose Matcher need, how do you load opencv.js, and how do you know it is ready?

Sources:
- OpenCV.js tutorials root (4.13.0): https://docs.opencv.org/4.13.0/d5/d10/tutorial_js_root.html
- Using OpenCV.js: https://docs.opencv.org/4.13.0/d0/d84/tutorial_js_usage.html
- Image processing / contours / thresholding / morphology / GrabCut tutorials (linked from the root page)
- Structural analysis and shape descriptors (C++ reference for matchShapes, moments, HuMoments): https://docs.opencv.org/4.x/d3/dc0/group__imgproc__shape.html

> Verification status: the docs.opencv.org pages could not be fetched from the build session (the site needed an approval that was not given in time). These notes are written from the content of those official pages as known, and **every function signature was cross-checked by running the same pipeline in OpenCV 5.0 for Python** (`tests/pipeline_check.py`). Re-open the links above before quoting them.

## Loading opencv.js and knowing when it is ready
- opencv.js is one ~10 MB JavaScript file. The official builds on docs.opencv.org embed the WebAssembly binary inside the file, so no separate `.wasm` request is made.
- After the script runs, the WebAssembly runtime still has to compile and start. Only then do `cv.Mat` and friends exist. The tutorial pattern is `cv['onRuntimeInitialized'] = () => { ... }`. Some builds expose a promise-like `cv` instead; robust code handles both and also polls for `cv.Mat` (see `shape.worker.js`).
- `cv.getBuildInformation()` returns the build report; the first line contains the OpenCV version (shown in the app's status pill).
- In this app opencv.js is loaded **once**, inside a Web Worker, with `importScripts()` (see 02).

## Step zero: find the person with a model (person segmentation, 2026-12-11)
Why: on a real phone photo of Angie in her living room (dark TV on a stand, chairs, suitcases, a dark wardrobe) the brightness pipeline outlined the TV. Her dark top and trousers were cut apart from her light face and arms by the single Otsu cut, so she became several small dark blobs, and the TV, one big dark blob, won the component score even with the edge penalty. A brightness threshold cannot tell a person from furniture; a model trained on people can.

| Part | Choice | Why |
|---|---|---|
| Library | MediaPipe Tasks Vision **1.3.0** (npm `@mediapipe/tasks-vision`, Apache-2.0), self-hosted in `vendor/mediapipe-tasks-vision-1.3.0/` | Only the model comes from Google; no CDN at run time. 1.3.0 ships `vision_bundle.js`, a classic-script (IIFE) build that defines `self.Vision`, so it loads with `importScripts` **in the existing classic worker**, next to OpenCV.js (the `.mjs` build would need a module worker, where `importScripts` for OpenCV.js does not work). Only `vision_wasm_internal.js/.wasm` (~15 MB) are needed: `useModule` defaults to false. |
| Model | Google's selfie segmenter, float16, `https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite` (~250 KB) | Group C, Lab 18 "Person segmentation". A numbered path could not be checked from the sandbox, so `latest` is used. |
| Where it runs | `shape.worker.js`: `loadPersonModel` (once, lazily on the first photo), `segmentPerson` (`ImageSegmenter.createFromOptions(fileset, {baseOptions: {modelAssetPath, delegate: 'CPU'}, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false})`, then `segment(imageData)` on the same ≤ 800 px ImageData OpenCV gets) | Off the main thread like OpenCV. The last confidence mask is the person; it is copied out (`getAsFloat32Array`) and `result.close()` frees MediaPipe's memory. |
| Mask → silhouette | `js/pipeline.js` `selectFromPersonMask`: probability ≥ **0.5** → 255; `morphologyEx` close + open with the clean-up kernel; `connectedComponentsWithStats`, drop specks < 0.2 %; keep the **biggest** blob (no edge penalty: the model already said it is a person, and real people touch the frame edge) | Same morphology as the brightness path; then the existing contour, measurement, overlap and recognition steps. GrabCut, if on, refines it as before. |
| No person | biggest blob < **1 %** of the photo (the smallest shape the app accepts anyway) → `{ok: false, reason: 'no-person'}` → "No dancer found" + tip (whole body in the frame) | **No fallback to brightness** when the model ran: in Angie's empty living room brightness outlines a suitcase. (Angie's rule, 2026-12-11.) |
| Fallback | brightness pipeline below, labelled **less reliable**, only when the model could not load or run (`unavailable`, `still-loading` after 20 s, `failed`), or by choice (switch off, manual threshold), or for the app's own drawn samples (`drawnSample`) | Offline first visits and browsers without WebGL in workers still get a result. |
| Recorded | `metrics.segmentation = {path: 'person model' or 'brightness', reason, personArea, modelMs}`; `result.segmentMs`, `result.opencvMs`, `result.ms` = both | Shown as "Found by" in the result panel, in the perf line, and per path on How it works. |
| Offline | `sw.js` cache `ballet-poses-v10`: the vendor files and the model URL are cache-first, stored on first use (not at install) | |

## The pipeline (silhouette → outline → measures → score)
With the person model, steps "Threshold" to "Split from furniture" below are replaced by step zero; the brightness pipeline is the fallback and the path for the drawn samples.
| Step | Function(s) | Why |
|---|---|---|
| Read pixels | `cv.matFromImageData(imageData)` | In a worker there is no DOM, so `cv.imread(canvasId)` is not available; the worker draws the ImageBitmap on an OffscreenCanvas and reads `ImageData`. On the main thread `cv.imread(img)` does the same job. |
| Grayscale | `cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)` | Colour of clothes doesn't matter, only light vs dark. |
| Denoise | `cv.medianBlur(gray, blur, 5)` | Edge-preserving: each pixel becomes the median of its 5×5 neighbourhood, so sensor noise and salt-and-pepper dust vanish while limb edges stay sharp. Replaced `GaussianBlur(5×5)` on 2026-12-11 (a Gaussian averages specks in instead of removing them and softens edges). Bilateral filtering was considered: also edge-preserving, but slower and it keeps impulse specks. |
| Threshold | `cv.threshold(blur, bin, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU)` | Otsu's method picks the cut between wall and dancer automatically. A manual value is offered as a slider. `cv.adaptiveThreshold` was considered but splits a dark, evenly lit body into fragments; it is better for text (the document scanner) than for silhouettes. |
| Polarity | look at the frame border; `cv.bitwise_not` if needed | The wall touches the border, so whichever colour dominates the border is the background. |
| Clean up | `cv.getStructuringElement(cv.MORPH_ELLIPSE, size)`, `cv.morphologyEx(..., cv.MORPH_CLOSE)` then `MORPH_OPEN` | Close small gaps (between arm and body), remove specks. Kernel ≈ 0.4 % × strength of the long side. |
| Select the person (2026-12-11) | `cv.connectedComponentsWithStats(bin, labels, stats, centroids, 8, cv.CV_32S)` | Every blob gets its area, bounding box and centroid. Blobs < 0.2 % of the frame are noise. Each other blob is scored `area × (1 − 0.5·|cx − W/2|/(W/2)) × (0.25 if it touches the left, right or top edge)`: furniture and door frames reach the frame edge, a dancer's feet may touch the bottom. Replaces "largest contour", which picked dancer + sofa. |
| Split from furniture (2026-12-11) | Otsu on the gray values **inside** the chosen blob (`otsuMasked`, a hand-written histogram loop: `cv.threshold` has no mask), `cv.morphologyEx(MORPH_OPEN)`, `connectedComponentsWithStats` again | Only if the chosen blob touches the frame edge (probably merged with furniture). A second Otsu cut = a two-level (multi-level) threshold: if the two classes' means differ by ≥ 30 gray levels, both classes are opened and re-scored, and the best piece that no longer touches the edge becomes the dancer. No guess about which class is her. Not adopted: automatic GrabCut (0.76–1.05 s per photo on a desktop in the browser, too slow for a phone, and it cannot separate same-colour objects either); opening with a large kernel (a real person's torso is as thick as furniture relative to her height). |
| Outline | `cv.findContours(personMask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)` | External outline of the selected person only. The tinted overlay is drawn from the same person mask, so furniture is no longer tinted. |
| Optional refine | `cv.grabCut(rgb, mask, rect, bgd, fgd, iters, cv.GC_INIT_WITH_MASK)` | Graph-cut foreground extraction, seeded from the person mask. Needs a 3-channel image (`COLOR_RGBA2RGB`). Slower: off by default. |
| Simplify | `cv.approxPolyDP(c, out, 0.001 * cv.arcLength(c, true), true)` | Fewer points to store; shape unchanged (tested). |
| Measure | `cv.boundingRect`, `cv.convexHull(c, hull, false, true)`, `cv.contourArea` | Height ÷ width (aspect) and solidity = area ÷ hull area ("how open" the shape is). |
| Compare (scored) | `cv.moments` (centroid), `cv.Mat.zeros`, `cv.drawContours(..., -1)` (fill), `cv.dilate`, `cv.bitwise_and`, `cv.bitwise_or`, `cv.countNonZero` | **Aligned-silhouette overlap**: both contours scaled to the same height, top edges and centroids aligned on a 160×160 canvas, filled, dilated 9 px (limb tolerance), then intersection ÷ union. Rotation-sensitive, which is right for dance. |
| Recognise | same overlap score against every reference in the library, best first | "Looks most like: Arabesque · 75 %" (sure when best ≥ 60 % and ≥ 10 points ahead). |
| Compare (reported) | `cv.matchShapes(a, b, cv.CONTOURS_MATCH_I2, 0)` | Distance between the two shapes' **Hu moments** (7 numbers invariant to position, scale and rotation). 0 = identical. |
| Draw | `cv.drawContours(out, vec, i, color, thickness, cv.LINE_AA, hierarchy, 0)` | Outline + hull on the result. The page draws it with `ctx.putImageData` (in a worker, `cv.imshow` has no canvas to draw on). |

### Measured on the sample photos (tests/pipeline_check.py, OpenCV 5.0 Python)
24 ballet poses (16 until 2026-12-10, then 8 more for the levels of training), each with a reference and an attempt (`samples/ballet-<pose>-reference|attempt.jpg`). The test is **recognition**: each attempt must score highest against its own reference, at least 60 %, and beat the runner-up by at least 10 points.

```
pose                  own  overlap matchShapes   runner-up
a-la-seconde          77%     0.71       1.135   attitude-devant     44%  PASS
arabesque-allongee    81%     0.75       0.538   arabesque           32%  PASS
arabesque             75%     0.69       0.427   arabesque-allongee  53%  PASS
attitude              84%     0.76       0.815   reverence           45%  PASS
attitude-devant       78%     0.73       0.890   developpe-devant    44%  PASS
cabriole              91%     0.83       0.866   grand-jete          22%  PASS
cambre                85%     0.79       0.486   tendu-derriere      31%  PASS
developpe-devant      81%     0.73       7.376   tendu-seconde       41%  PASS
ecarte                81%     0.74       0.185   attitude-devant     60%  PASS
fifth-en-haut         93%     0.85       8.712   first-bras-bas      66%  PASS
first-bras-bas        84%     0.77       0.149   fifth-en-haut       65%  PASS
fourth-croise         76%     0.75       0.714   tendu-derriere      53%  PASS
grand-jete            66%     0.59       8.420   cabriole            22%  PASS
grand-plie-first      94%     0.85       0.159   tendu-seconde       31%  PASS
pas-de-chat           83%     0.77       0.430   reverence           34%  PASS
penche                79%     0.75       0.368   a-la-seconde        37%  PASS
port-de-bras-forward  88%     0.81       0.478   pas-de-chat         35%  PASS
retire                93%     0.86       1.162   fifth-en-haut       57%  PASS
reverence             70%     0.69       0.932   arabesque-allongee  37%  PASS
second-plie           80%     0.73       0.289   sous-sus            44%  PASS
sous-sus              80%     0.72       0.865   tendu-seconde       48%  PASS
tendu-derriere        86%     0.81       1.701   fourth-croise       50%  PASS
tendu-devant          77%     0.75       0.674   tendu-seconde       59%  PASS
tendu-seconde         77%     0.69       9.222   tendu-devant        56%  PASS
```

(2026-12-11: `pipeline_check.py` now also runs part 2, the person-model step fed a synthetic probability map of each sample: 24/24 PASS; an empty map gives "no dancer found" and no map gives the same brightness outline.) All 24 PASS (own pose 66–94 %, at least 19 points ahead of the runner-up; re-run 2026-12-11 after the median filter and person selection: still 66–94 %, margin ≥ 18 (tendu devant 77 % vs tendu à la seconde 59 %)). Note the matchShapes column: 7.6–8.9 for the *same* pose (développé devant, fifth en haut, grand jeté, tendu à la seconde).

**Why overlap, not Hu moments:** the first sample set (a salsa dip and one styling pose, 2026-11-22) separated fine with `matchShapes`. With thin-limbed poses (four salsa styling poses, then 16 ballet poses) it failed: Hu moments 5–7 are close to zero and flip sign between near-identical poses (hip-hand: 8.05 for the *same* pose, while two *different* poses scored 0.32). Even the first four Hu moments could not separate the poses, because thin arms barely change them. Aligned overlap separates them with a clear gap (same ≥ 0.71, different ≤ 0.48).

Score formula (same in Python and JS): `outline = clamp((overlap − 0.35) / (0.90 − 0.35)) × 100`, blended 60 % outline + 25 % proportions (aspect ratio) + 15 % openness (solidity).

## The one rule: delete every Mat
Every `cv.Mat`, `cv.MatVector` and every Mat returned by `contours.get(i)` lives in WebAssembly memory and must be freed with `.delete()`. The app registers each one with a tracker and frees all of them in a `finally` block, then reports "Mats still in memory: 0".

## Honest limits
- The person model finds *which pixels are a person*, nothing more. It was trained on people facing a phone camera, so a full-length dancer far away, a dark room or a leg at the frame edge can give a rougher mask, and objects held closely join the outline (the astronaut's helmet, the cameraman's camera).
- The comparison is still OpenCV's outline, not joints. Elbow/knee positions need a pose-landmark model (e.g. MediaPipe Pose Landmarker), which this app does not use.
- Drawn stick figures are not people to the model: pushed through it (`how-it-works.html?synthetic=model`) the original set scores 9/48 and the held-out set 11/48, so drawn photos use the brightness pipeline.
- Clothes the same colour as the wall break the threshold; the manual slider helps.
- Brightness fallback only: furniture is removed when it stands apart from the dancer, or when it touches her, reaches the frame edge and differs from her clothes by ≥ 30 gray levels. It still joins her outline when it is nearly as dark as her clothes (held-out low sofa: gap 11–23 levels) or touches her without reaching the frame edge (armchair, dining chair, potted plant).

## Evaluation of the noise and person-selection change (2026-12-11)
Protocol: the held-out set (`tests/make_heldout.py`, 48 photos: 24 busy rooms in four new layouts, 8 noisy-dim, 8 specks, 8 busy-dim) was generated and frozen **before** the change; parameters (median 5, speck 0.2 %, edge penalty 0.25, split gap 30) were set once and checked only on `samples/` and the original 48; the held-out set was run only to report. Real browser (OpenCV.js 4.10, headless Chromium); the Python twin (`tests/evaluate_testset.py`) gives the same counts.

| | before | after |
|---|---|---|
| Original 48 | 41/48 (85 %) · busy 0/6 | 47/48 (98 %) · busy 6/6 |
| Held-out 48 | 24/48 (50 %) · busy 4/24, busy-dim 4/8 | 34/48 (71 %) · busy 12/24, busy-dim 6/8 |
| ms per photo (desktop browser) | 132 / 125 | 164 / 148 |

The noise variants (noisy-dim, specks) were already 8/8 before and stay 8/8: the gain is from person selection.

## Evaluation of person segmentation (2026-12-11)
Protocol: parameters set once before any run (mask threshold 0.5, no-person rule 1 %, the existing clean-up kernel), checked only on the samples, the original 48 and the public real photos; the held-out set was only reported. A first design (model sees no one → fall back to brightness) was replaced by Angie's rule (model sees no one → "No dancer found") because of her empty-room photo, not because of any score. Real browser: OpenCV.js 4.10 + MediaPipe Tasks Vision 1.3.0 in headless Chromium.

**The model used in testing:** the build sandbox could not reach storage.googleapis.com, so Playwright served a stand-in at the official URL: Google's `selfie_segmentation.tflite` from npm `@mediapipe/selfie_segmentation` 0.1.1675465747 (the selfiesegmentation_mlkit 256 × 256 network) with ImageSegmenter metadata added by MediaPipe's metadata writer (`tests/browser/make_model_fixture.py`). Without the metadata ImageSegmenter refuses it ("requires specifying NormalizationOptions metadata"). The exact downloaded `selfie_segmenter.tflite` was not exercised.

| | before (brightness only, 254fa77) | after |
|---|---|---|
| Real photos (person model) | — | 3/3 checks (astronaut IoU 0.71, cameraman IoU 0.97, empty room "No dancer found"); with the model blocked 0/3 |
| Original 48 (brightness pipeline) | 47/48 · 162 ms | 47/48 · 168 ms (same miss: mirrored arabesque) |
| Held-out 48 (brightness pipeline) | 34/48 · 149 ms | 34/48 · 155 ms (same 14 misses) |
| Original 48 through the person model (report only) | — | 9/48 · 163 ms (40 seen as a person, 8 "no dancer") |
| Held-out 48 through the person model (report only) | — | 11/48 · 153 ms (36 seen, 12 "no dancer") |
| Real photo, per photo | — | 86–129 ms (first photo after loading 288 ms); model load 0.35–0.6 s from a local server |

Screenshot: `docs/img/person-model-outlines.jpg` (model: astronaut, cameraman, empty room; model blocked: astronaut, empty room).
