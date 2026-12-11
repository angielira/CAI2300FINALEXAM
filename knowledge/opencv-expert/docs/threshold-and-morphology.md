# Thresholding and morphology for silhouettes

Sources: https://docs.opencv.org/4.x/d7/d4d/tutorial_py_thresholding.html · OpenCV.js image processing tutorials (linked from https://docs.opencv.org/4.13.0/d5/d10/tutorial_js_root.html). Not fetched in the build session; verified by running in OpenCV 5.0 Python.

- `cv.threshold(src, dst, thresh, maxval, type)`. With `cv.THRESH_BINARY + cv.THRESH_OTSU`, the `thresh` argument is ignored and Otsu's method picks the value that best separates a two-peaked histogram (wall vs dancer). The chosen value is returned.
- `cv.adaptiveThreshold` computes a threshold per neighbourhood: excellent for text on uneven paper, bad for a large uniform dark body (it hollows it out). Not used here.
- Denoise first. Since 2026-12-11 the app uses `cv.medianBlur(src, dst, 5)` (edge-preserving, removes salt-and-pepper; https://docs.opencv.org/4.x/d4/d13/tutorial_py_filtering.html) instead of `cv.GaussianBlur(src, dst, new cv.Size(5,5), 0, 0, cv.BORDER_DEFAULT)`.
- `cv.morphologyEx(src, dst, cv.MORPH_CLOSE, kernel, new cv.Point(-1,-1), 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue())` fills small holes/gaps; `MORPH_OPEN` removes specks. Kernel: `cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(k,k))` (delete it).
- Measured (ballet-arabesque-reference.jpg): Otsu area 32 652 px; manual 120 → 32 456; manual 160 → 71 204 (the floor joins the shape: too high); 200 → 224 952 (the wall too). That is why the slider exists. 

## Picking the person, not the furniture (2026-12-11)
- `cv.connectedComponentsWithStats(bin, labels, stats, centroids, 8, cv.CV_32S)` returns the label count; `stats` is n×5 int32 (`CC_STAT_LEFT, TOP, WIDTH, HEIGHT, AREA`), `centroids` n×2 float64. All three are Mats: track them. Read `stats.data32S` / `labels.data32S` only after your last allocation (Wasm memory growth detaches old views).
- Score = area × centrality × 0.25 if the blob touches the left/right/top edge; drop blobs < 0.2 % of the frame. If the winner touches the edge, Otsu again on the gray values under its mask (`cv.threshold` has no mask argument, so the histogram loop is hand-written in `otsuMasked`), split if the class means differ by ≥ 30, keep the best piece free of the edge.
- Measured (browser, OpenCV.js 4.10): original 48-photo set 41 → 47 correct (busy 0/6 → 6/6); held-out set (never tuned on) 24 → 34; 132 → 164 ms per photo on a desktop. GrabCut on the same busy photos: 0.76–1.05 s, so it stays optional.
