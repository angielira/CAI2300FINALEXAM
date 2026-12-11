# 07 · Sources and verification status

| Source | Used for | Status in the build session (2026-11-22) |
|---|---|---|
| https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB | 03, IndexedDB expert | Fetched and summarised |
| https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria | 03 | Fetched and summarised |
| https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/instantiateStreaming_static | 02, 04 | Fetched and summarised |
| https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers | 02 | Fetched and summarised |
| https://docs.netlify.com/manage/routing/headers/ | 04 | Fetched and summarised |
| https://docs.opencv.org/4.13.0/d5/d10/tutorial_js_root.html and sub-pages; https://docs.opencv.org/4.x/d4/d13/tutorial_py_filtering.html (median filter, added 2026-12-11) | 01, OpenCV expert | **Not fetched** (approval needed). Written from the official tutorials as known; every function was cross-checked by running the pipeline in OpenCV 5.0 for Python (`tests/pipeline_check.py`). |
| https://webassembly.org/ | 02 | **Not fetched** (approval needed). Summarised from the official page as known. |
| https://developer.chrome.com/docs/devtools/storage/indexeddb | 05 | **Not fetched** (approval needed). Steps match Chrome's Application panel. |
| https://code.claude.com/docs/en/sub-agents, https://code.claude.com/docs/en/skills | agents and skills | **Not fetched** (approval needed). Format follows the documented frontmatter (`name`, `description`, `tools`, `model`, `skills`). |
| https://developer.apple.com/design/human-interface-guidelines/ | designers | **Not fetched**. Principles summarised as known. |
| https://www.abt.org/explore/learn/ballet-dictionary/ | 06, ballet coach (pose definitions, levels, 2026-12-10) | **Not fetched** (sandbox). Pose definitions written from classical vocabulary as known; re-verify there. |
| https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter, https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter/web_js | 01, person segmentation (2026-12-11) | **Not fetched** (sandbox). The API was verified by running it: `@mediapipe/tasks-vision` 1.3.0 from npm (`vision.d.ts`, `ImageSegmenter.createFromOptions`, `segment`, `confidenceMasks`) in a classic Web Worker in Chromium. |
| https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite | the model the app loads | **Not reachable** from the build sandbox (host blocked). Whether a numbered path (e.g. `/float16/1/`) exists could not be checked, so the app uses `latest`. Tests used Google's `selfie_segmentation.tflite` from npm `@mediapipe/selfie_segmentation` 0.1.1675465747 with ImageSegmenter metadata (normalisation 0..1, label "person") added by MediaPipe's metadata writer (pip `mediapipe` 0.10.21), served at that URL by Playwright. |
| https://www.npmjs.com/package/@mediapipe/tasks-vision | vendored library | Installed from registry.npmjs.org: version 1.3.0, integrity sha512-o6WLaHNBATRfbPJxK/gtsE8qpl4FWyyXNnDBERwRWymZ7Ep+/IcDdvj9hq0OYxotTgW1g8c2HCPRJwkFRVD1qA== |
| https://scikit-image.org/docs/stable/api/skimage.data.html | real test photos | Licences read from the installed scikit-image 0.26.0 docstrings (astronaut: public domain; camera: CC0). |

To refresh any "not fetched" note: open the link, compare, and update the note in `docs/` and in `knowledge/<agent>/docs/`.
