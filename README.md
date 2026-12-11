# Ballet Pose Matcher

**Live app: https://balletpose.netlify.app**

Practise 24 ballet positions in three levels of training (Beginner, Intermediate, Advanced: from first position to grand jeté) with computer vision that runs **entirely in your browser**. The app scores your pose against a reference and recognises which pose it is.
Take or upload a photo against a plain wall. **OpenCV.js** finds your silhouette and compares it with your reference poses. **WebAssembly** makes it fast, inside a **Web Worker** so the page never freezes. **IndexedDB** keeps your reference poses and practice history on your own computer.

## Who it is for

An adult ballet student who practises at home between weekly classes. Without a teacher or a studio mirror she cannot tell whether her arabesque or retiré matches the shape she was taught, and a wrong habit practised all week has to be corrected in the next class. She photographs her pose against a wall; the app outlines her, scores the shape against her reference, and names the pose it looks like.

CAI 2300 · Computer Vision final exam · OpenCV.js + WebAssembly + IndexedDB, deployed on Netlify.

## Try it in 30 seconds
1. Open the app and wait for the pill to say **Ready · OpenCV 4.x** (the first visit downloads ~10 MB).
2. Click **Add all 24 poses to my library**. The app outlines each reference photo with OpenCV.js and saves it in IndexedDB.
3. In the gallery, click any pose's **Attempt**: the shape is outlined, the matching reference appears as a dashed ghost, you get a score (arabesque ≈ 75 %) and a coach tip, and the app says which pose it looks like ("Looks most like: Arabesque · 75 %").
4. Reload the page: the reference and the attempt are still in the **Library**. That's IndexedDB.

## Levels of training
| Level | Pass mark | Opens when | Poses |
|---|---|---|---|
| Beginner | 65 % | always | first position bras bas, second position plié, fifth position en haut, fourth position croisé, grand plié in first, tendu devant, tendu à la seconde, tendu derrière |
| Intermediate | 70 % | 5 of 8 Beginner poses passed | retiré, sous-sus, cambré back, port de bras forward, développé devant, attitude devant, arabesque, révérence |
| Advanced | 80 % | 5 of 8 Intermediate poses passed | à la seconde, écarté, attitude derrière, penché, arabesque allongée, cabriole devant, pas de chat, grand jeté |

The gallery has a tab per level. The result panel says whether the attempt passed for that pose's level ("Passed · Beginner pass mark 65%" or "Not passed yet · … 3 points to go"). A locked level still shows its poses, greyed, with what is needed to unlock it. **Unlock all levels** (teacher / preview) opens every level without changing her progress. Progress is worked out from the practice history already saved in IndexedDB, so it survives a reload and there is no schema change (database still v1). Details and the reasoning for the pass marks: [`docs/06-ballet-pose-matching.md`](docs/06-ballet-pose-matching.md).

## How it works
| | Technology | Job in this app |
|---|---|---|
| 👁 eyes | **OpenCV.js** | grayscale → median denoise (`medianBlur`) → Otsu threshold → clean-up (morphology) → pick the person (`connectedComponentsWithStats`) → split her from furniture she touches (second Otsu cut inside the blob) → `findContours` → optional `grabCut` → measures (`boundingRect`, `convexHull`) → compare: aligned-silhouette overlap (`moments`, `drawContours`, `dilate`, `bitwise_and/or`, `countNonZero`), plus `matchShapes` (Hu moments) reported |
| 💪 muscle | **WebAssembly** | OpenCV's C++ compiled to Wasm; loaded once in `shape.worker.js`; every `cv.Mat` is deleted ("Mats still in memory: 0") |
| 🧠 memory | **IndexedDB** | database `balletposes` v1: `references`, `attempts`, `settings` (photos stored as Blobs) |

### Course techniques and the file each lives in

| Technique (course menu) | Group | Lab | What it does here | File |
|---|---|---|---|---|
| Thresholding (Otsu and manual) and masks | A. Image fundamentals | 01, 02 | Splits the photo into dancer and wall; the mask is the silhouette | `js/pipeline.js`: `analyzeShape` steps 1–2 |
| Filtering: median filter (edge-preserving denoise) and morphology | A. Image fundamentals | 08 | `medianBlur` removes sensor noise and dust before the threshold without blurring limb edges; `morphologyEx` closes gaps and removes specks after it | `js/pipeline.js`: `analyzeShape` steps 0 and 3 |
| Multi-level thresholding (Otsu applied twice) | A. Image fundamentals | 01, 02 | A second Otsu cut on the pixels inside a blob that touches the frame edge separates the dancer from furniture of a different darkness | `js/pipeline.js`: `otsuMasked`, `selectPerson` (step 5) |
| Connected components and object selection | B. Shapes, geometry and motion | 05 | `connectedComponentsWithStats` labels every blob (area, box, centre); specks are dropped and the dancer is the big, central blob that does not touch the frame edge | `js/pipeline.js`: `components`, `selectPerson` (step 4) |
| Contours, counting and shape measurement | B. Shapes, geometry and motion | 05 | Finds the outline, measures aspect, convex hull and openness, aligns shapes on their moments | `js/pipeline.js`: `largestContour`, `normalizedMask`, steps 6–7 |
| Silhouette overlap (pixel arithmetic on masks) | A. Image fundamentals | 01, 02 | `bitwise_and` / `bitwise_or` of aligned masks gives the score and recognises the pose | `js/pipeline.js`: `silhouetteOverlap` |

The pipeline runs in a Web Worker (`shape.worker.js`); the page is `js/app.js`; storage is `js/db.js`; the live evaluation is `js/evaluate.js`.

### Test set and evaluation

`testset/` holds 48 photos with known poses (2 per pose, all 24 poses), listed in `testset/manifest.json` and generated by `tests/make_testset.py`: 24 sloppier attempts plus six each of a mirrored dancer, a busy room, dim light and a tilted phone. They are synthetic silhouettes, made harder than the built-in practice attempts on purpose. `testset/heldout/` holds 48 more photos (`tests/make_heldout.py`) that were generated **before** the noise and person-selection change and never used to tune it: 24 busy rooms in four new layouts (armchair + floor lamp, bookshelf + potted plant, a dining chair as dark as the leotard + window frame, a low sofa nearly as dark as the leotard + TV), and 8 each of heavy noise in dim light, dust and scuff marks, and a busy room in dim light. The **How it works** page runs the app's real pipeline on both sets in the visitor's browser and shows the accuracy, by level and by condition, every mistake and two real failures with the reason. `python3 tests/evaluate_testset.py [heldout]` gives the same counts in Python.

Last run (2026-12-11, OpenCV 4.10 in headless Chromium, 24 poses), before → after the median filter and person selection:
- **Original 48: 41 → 47 correct (85 % → 98 %).** By level: Beginner 13 → 16/16, Intermediate 15 → 15/16, Advanced 13 → 16/16. By condition: sloppy 24/24 → 24/24, mirrored 5/6 → 5/6, busy 0/6 → 6/6, dim 6/6 → 6/6, tilted 6/6 → 6/6. The one miss left is a mirrored arabesque read as à la seconde. The person-selection step was designed while looking at this set, so this number is flattering.
- **Held-out 48: 24 → 34 correct (50 % → 71 %).** By level: Beginner 7 → 12/16, Intermediate 8 → 10/16, Advanced 9 → 12/16. By condition: busy 4 → 12/24, busy-dim 4 → 6/8, noisy-dim 8/8 → 8/8, specks 8/8 → 8/8. Still failing: the low sofa (nearly as dark as her, so the second Otsu cut finds groups only 11–23 gray levels apart, under the 30-level rule) and furniture or a plant she touches that does not reach the frame edge (armchair, dining chair, plant), so it is never split off.
- Average time per photo on a desktop browser: 132 → 164 ms (original), 125 → 148 ms (held-out). Not measured on a phone.

(The 16-pose set scored 27 / 32, 84 %; the 24-pose set scored 41 / 48 before this change.) To add real photos, put them in `testset/` and append `{file, pose, condition, source}` entries to the manifest.

Read more on the in-app **How it works** page. Every link the project relies on is on the **Resources** page.

## Run locally
```bash
python3 -m http.server 8765     # then open http://localhost:8765 in Chrome
```
Any static server works. There is no build step.

## Deploy on Netlify
1. app.netlify.com → **Add new project → Import an existing project → GitHub** → pick this repo.
2. Build command: *empty*. Publish directory: `.`. No environment variables. **Deploy**.
3. `netlify.toml` already sets the publish folder and headers (`application/wasm` for `.wasm`, `no-cache` for the service worker). Every push to `main` redeploys.

OpenCV.js is loaded from the official build at `docs.opencv.org` (4.13.0, falling back to 4.x). The service worker caches it after the first visit. To self-host it instead, see `docs/04-netlify-deployment.md`.

## Tests
```bash
python3 tests/pipeline_check.py           # recognition of all 24 ballet poses: RESULT: PASS
python3 tests/evaluate_testset.py         # the 48-photo test set in Python (add 'heldout' for the held-out set)
python3 -m http.server 8765 &             # then the Chrome tests (Node 22, no packages):
node tests/browser/cdp.mjs "http://127.0.0.1:8765/tests/browser/db.test.html?phase=write" --profile /tmp/p --wait '/^(PASS|FAIL)/.test(document.title)' --print 'document.getElementById("log").textContent'
#   ...repeat with phase=read (new Chrome process, same profile) and phase=reset
python3 tests/browser/make_fixture.py
node tests/browser/cdp.mjs http://127.0.0.1:8765/index.html --profile /tmp/p2 --wait '/error|ready/.test(document.getElementById("status").className)' --print "$(cat tests/browser/flow.test.js)"
```
Also `tests/browser/states.test.js`, `gallery.test.js` and `levels.test.js` run the same way as `flow.test.js`; then run `levels-reload.test.js` in a new Chrome process with the same `--profile` as `levels.test.js`.

Last run (2026-12-11): pose recognition 24/24 PASS (own pose 66–94 %, always ≥ 18 points ahead of the runner-up) · IndexedDB 14/14 PASS across a browser restart · UI states 6/6 · UI flow 15/15 · gallery 9/9 · levels 20/20 + 5/5 after a browser restart · real OpenCV.js: 0 Mats in memory after each of 103 analyses.

## The agent team
Built by an orchestrated team of 12 Claude Code agents (`.claude/agents/`) with 11 shared skills (`.claude/skills/`) and a knowledge folder each (`knowledge/<agent>/docs` + `examples`).

| Name | Agent | Model | Role |
|---|---|---|---|
| Atlas | orchestrator | opus | plans, delegates in parallel, reviews, logs hand-offs |
| Iris | opencv-expert | opus | the vision pipeline and its calibration |
| Forge | wasm-expert | opus | Web Worker, WebAssembly memory, restarts |
| Ledger | indexeddb-expert | sonnet | the database, persistence, Reset app data |
| Wren | ux-designer-apple-hig | sonnet | flow and states |
| Sable | ui-designer-apple-liquid-glass | sonnet | liquid-glass styling |
| Juno | frontend-engineer | sonnet | the page, camera, library |
| Vera | qa-tester | sonnet | tests in a real Chrome |
| Margot | ballet-coach | sonnet | ballet poses, photo guidance, coach tips |
| Harbor | netlify-deployer | haiku | netlify.toml, deploy checklist |
| Quill | docs-writer | haiku | README, How it works, Resources |
| Echo | meta-agent | sonnet | keeps agents, skills and knowledge in sync |

**Who did what and where they handed work to each other:** [`docs/handoff-log.md`](docs/handoff-log.md) (1–25 build, 26–41 review, 42–52 salsa styling poses, 53–63 the switch to 16 ballet poses, 64–70 slippers, 71–87 24 poses and levels of training, 88+ noise removal and person selection). Highlights: the coach rejected the first dip sample and the first score scale; Hu moments failed on thin-limbed poses, so Iris switched the score to aligned overlap; Forge made Iris track every `contours.get(i)` Mat and cap photos at 800 px; Vera's screenshots caught hidden elements still showing.

Research: [`docs/`](docs/README.md) · Roster: [`docs/expert-roster.md`](docs/expert-roster.md) · Models and personalities: [`docs/agent-brains.md`](docs/agent-brains.md)

## When the app gets stuck
- Click **Reset app data** (bottom right). It deletes the database, caches and service worker, then reloads.
- Frozen page: right-click → **Inspect** → **Application** → **IndexedDB → balletposes** to look, or **Storage → Clear site data**.
- Another tab open on an old version: close it and reload (the app tells you).
- Full table of causes and fixes: [`docs/05-troubleshooting-devtools.md`](docs/05-troubleshooting-devtools.md).

## Limits
OpenCV compares whole-body outlines. It does not find joints or judge turnout, placement or musicality. It removes furniture that stands apart from the dancer, and furniture she touches if it reaches the frame edge and is clearly lighter or darker than her clothes; furniture as dark as her clothes that she touches still joins her outline, so a plain wall works best. Side-on photos can't tell a front extension from a side one.

## Repo map
```
index.html, how-it-works.html, resources.html   pages
css/app.css                                      styles (Sable)
js/app.js, js/db.js, js/pipeline.js              page (Juno), IndexedDB (Ledger), vision (Iris)
js/evaluate.js                                   live test-set evaluation on How it works
testset/                                         48 labelled test photos + manifest.json
testset/heldout/                                 48 held-out photos (never tuned on) + manifest.json
shape.worker.js, sw.js                           Web Worker (Forge), offline cache
samples/                                         24 ballet poses × (reference + attempt)
tests/make_testset.py, tests/make_heldout.py     regenerate testset/ and testset/heldout/
tests/evaluate_testset.py                        Python twin of the How it works evaluation
tests/                                           pipeline check (Python) and Chrome tests
docs/                                            research, roster, brains, hand-off log
.claude/agents, .claude/skills                   the team
knowledge/<agent>/{docs,examples}                each agent's knowledge
tools/gen_team.py                                regenerates the team files from one table
netlify.toml                                     static deploy config
```
