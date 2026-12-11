# Hand-off log: who did what, and where they handed work to each other

**Request to the orchestrator (Atlas):** build the Salsa Shape Matcher and make it deploy-ready for Netlify, with experts working in parallel, handing work through Atlas, and reviewing each other.

**How the experts ran (plain statement):** this build happened in one Claude session, the same session that created the agents. Agents created in a session load only when a new session starts, so Claude worked through each expert's agent file, skills and knowledge folder in turn and logged every hand-off below. To have the separate expert agents (with their own models) review the work, open a new Claude Code session on this repo and send the review prompt at the end of this file.

## Plan (dependency waves)
| Wave | In parallel | Waits for |
|---|---|---|
| 1 | Iris (pipeline + Python twin + sample photos), Ledger (database), Wren (flow and states), Rosa (salsa content), Harbor (netlify.toml) | nothing |
| 2 | Forge (worker + service worker), Sable (styles), Vera (test harness) | Iris; Wren; Iris + Ledger |
| 3 | Juno (page, camera, library UI, ghost outline) | Forge, Ledger, Sable, Rosa |
| 4 | Reviews: Forge→Iris, Iris→Forge, Wren+Sable→Juno, Vera runs everything | wave 3 |
| 5 | Quill (README, How it works, Resources), Echo (agents, skills, knowledge sync) | wave 4 |

## Hand-offs
| # | From → To | What | Why | Outcome |
|---|---|---|---|---|
| 1 | User → Atlas | The request | user talks only to Atlas | plan above |
| 2 | Atlas → Iris | Silhouette pipeline + score | wave 1 | `tests/pipeline_check.py`, `js/pipeline.js` |
| 3 | Atlas → Rosa | Which salsa shapes, photo guidance | wave 1 | dip, ending pose, shine styling, cross-body finish; `docs/06` |
| 4 | Rosa → Atlas → Iris | "The dip sample doesn't read as a dip: follower's legs point the wrong way" | review of the sample photos | Iris regenerated `samples/` with the follower arching back, feet on the floor |
| 5 | Iris → Atlas → Rosa | First scores: same shape 50–56 %, different 16–18 % | ask whether the scale feels right | Rosa: "a near-identical dip must read as a high score" → recalibrate |
| 6 | Atlas → Iris | Recalibrate | Rosa's review | `100/(1+(d/1.5)^3)` → same 85–92 %, different 23–29 %; PASS |
| 7 | Atlas → Ledger | IndexedDB schema, blocked upgrades, reset | wave 1 | `js/db.js` (v1: references, attempts, settings) |
| 8 | Atlas → Wren | Flow and every state | wave 1 | 3 steps + library; state table in `knowledge/ux-designer-apple-hig/docs/states-of-this-app.md` |
| 9 | Atlas → Harbor | netlify.toml | wave 1 | publish `.`, wasm MIME, `sw.js` no-cache |
| 10 | Iris → Atlas → Forge | `js/pipeline.js` API | Forge wraps it in the worker | `shape.worker.js` |
| 11 | Forge → Atlas → Iris | Review: `contours.get(i)` returns new Mats; are they tracked? Cap photo size | memory review | Iris tracks every `get(i)` and clone; 800 px cap agreed |
| 12 | Iris → Atlas → Forge | Review: worker must handle builds where `cv` is promise-like and builds using `onRuntimeInitialized` | cv API review | Forge's `waitForRuntime` handles both + polls for `cv.Mat` |
| 13 | Forge → Atlas → Harbor | opencv.js could not be downloaded in the build sandbox; load the official build from docs.opencv.org (4.13.0, fallback 4.x), embedded Wasm | hosting decision | netlify.toml keeps the `/vendor/*` and `*.wasm` rules for self-hosting later; `docs/04` |
| 14 | Wren → Atlas → Sable | Flow and states | styling input | `css/app.css` (liquid glass, dark mode) |
| 15 | Forge, Ledger, Sable, Rosa → Atlas → Juno | worker, database, styles, coach text | integration | `index.html`, `js/app.js`, camera with self-timer, ghost outline |
| 16 | Iris → Atlas → Juno+Iris | Simplification `approxPolyDP` at 0.2 % lowered same-shape scores to 76–85 % | measured | changed to 0.1 % in JS **and** Python → 93 % / 82 % |
| 17 | Atlas → Vera | Test everything in Chrome | wave 4 | `tests/browser/cdp.mjs`, `db.test.html`, `flow.test.js` |
| 18 | Vera → Atlas → Vera | `--dump-dom` snapshots before IndexedDB finishes (false FAILs) | test tooling | Vera wrote a DevTools-protocol driver that waits for results |
| 19 | Vera → Atlas → Sable | Screenshot: spinner, empty score ring and both library tabs visible at once | visual bug | `[hidden] { display:none !important }`; re-screenshot clean |
| 20 | Vera → Atlas → Juno | Flow test with the Python-OpenCV result: score 93, coach text, 6 metrics, auto-save, history row | integration test | 9/9 PASS |
| 21 | Vera → Atlas | IndexedDB write → new Chrome process → read → reset | persistence | 9 + 3 + 2 PASS |
| 22 | Atlas → Quill | README, How it works, Resources | wave 5 | pages linked from the app header and footer |
| 23 | Atlas → Echo | Agents, skills, knowledge folders, roster, brains | wave 5 | `tools/gen_team.py` generates `.claude/` + roster + brains from one table |
| 24 | Echo → Atlas → Iris, Forge, Ledger | Run your knowledge examples | "run every example you can" | Python examples, Mat tracker, worker demo, blocked-upgrade demo all PASS (recorded in each `examples/README.md`) |
| 25 | Atlas → User | Summary | done | this file + README |

## Which expert did what
- **Atlas (orchestrator):** plan, waves, every hand-off, acceptance.
- **Iris (OpenCV.js):** pipeline, Python twin, sample photos, score calibration, reviewed Forge's cv usage.
- **Forge (WebAssembly):** worker, loading/readiness, transfers, 30 s restart, Mat leak review, service worker.
- **Ledger (IndexedDB):** schema v1, transactions, Blobs, quota and blocked-upgrade handling, Reset app data, DB tests.
- **Wren (UX) & Sable (UI):** flow, states, copy; liquid-glass styles, dark mode, accessibility.
- **Juno (front end):** page, camera with timer, library, ghost outline, settings persistence.
- **Vera (QA):** test harness, found 3 real problems (#18, #19, and the stale-cache note in the README).
- **Rosa (salsa coach):** shapes, photo guidance, coach tips, rejected the first dip sample and the first score scale.
- **Harbor (Netlify):** netlify.toml and the deploy checklist.
- **Quill (docs):** README, How it works, Resources.
- **Echo (meta):** the team files and knowledge folders.

## What the tests prove, and the limits
- Proven: the vision algorithm on the samples (OpenCV 5.0 Python, same steps as the JS); every Mat freed (tracker); a stuck worker is restarted; the library survives a full browser restart; Reset deletes it; the UI flow end to end with a real OpenCV result.
- Not proven in the sandbox: the real opencv.js download inside the worker (blocked there). Verify on the live Netlify URL: the pill must turn green "Ready · OpenCV 4.x", and a sample must score.

## Review prompt for a new Claude Code session
```
@agent-orchestrator Review the Salsa Shape Matcher that is on main. Run the experts in parallel: Iris and Forge review js/pipeline.js and shape.worker.js against their knowledge folders (every cv.Mat deleted, OpenCV.js loads once in the worker); Ledger reviews js/db.js; Vera runs python3 tests/pipeline_check.py and the browser tests in CLAUDE.md, then opens the app in Chrome and checks the OpenCV.js status pill reaches Ready and a sample scores. Fix anything that fails, append your hand-offs to docs/handoff-log.md, push to main, and tell me which expert did what.
```

## Review session 2026-11-23 (orchestrator review, experts as roles)

**How the experts ran (plain statement):** none of the experts ran as a separate agent in this session. Atlas was launched as a subagent with only Read, Write, Edit and Bash, and no tool to start other agents. So Atlas did each expert's review in turn, against that expert's knowledge folder (`knowledge/<agent>/docs` + `examples`), and had a *different* expert's lens re-check each fix, backed by an executed test. Rows 26–40 are role hand-offs within one agent, not separate model runs. To get truly independent reviews, start a new Claude Code session and invoke the experts directly. Also unverified: the real opencv.js in the worker. docs.opencv.org is blocked here and third-party copies were not used, so the cv calls were checked by reading against the knowledge folders, with Python OpenCV (cv2) checking the algorithm and the constants.

| # | From → To | What | Why | Outcome |
|---|---|---|---|---|
| 26 | User → Atlas | Review main: Iris+Forge (pipeline, worker), Ledger (db + blocked/versionchange/reset), Wren/Sable (UI states), Vera (all tests) | review request | plan: one parallel wave of 5 reviews, then cross-reviews of each fix, then Vera re-runs everything |
| 27 | Atlas → Vera | Baseline: `pipeline_check.py`, db write/read/reset, flow test (server started on 127.0.0.1:8765) | find out where things stand before any fix | PASS: 93 %/82 % same vs 23–27 % different; db 9+3+2; flow 9/9 |
| 28 | Atlas → Iris | `js/pipeline.js` cv 4.x API (signatures, constants, Otsu return, grabCut mask, matchShapes I2) | review | API usage correct; cv2 confirms `GC_INIT_WITH_MASK=1`, `CONTOURS_MATCH_I2=2`, the seeded GrabCut gives 38.6k/34.6k px on the samples. **Defect:** `grabCutRefine` reads `mask.data` from before `cv.grabCut` + `new cv.Mat` (pipeline.js:79/92); if Wasm memory grows, that view is detached → empty or garbage mask. Low note: JS checks min area on the raw contour, Python on the simplified one (pipeline.js:136 vs pipeline_check.py:40), well under 1 % difference, not changed |
| 29 | Atlas → Forge | `shape.worker.js` + pipeline memory: loads once, readiness, always replies, every Mat freed | review | Loads once (single `loading` promise, `importScripts` loop with fallback); `waitForRuntime` covers promise-like + `onRuntimeInitialized` + poll; every Mat (incl. `contours.get(i)`, clones) tracked and freed in `finally`. **Defects:** ImageBitmap not closed when OpenCV is not ready (worker:89); OpenCV.js C++ exceptions arrive as a bare number, so the user saw e.g. "That didn't work. 6684712" (worker:101) |
| 30 | Atlas → Ledger | `js/db.js` + blocked / versionchange / reset paths in `js/app.js` | review | Schema only in `onupgradeneeded`, versionchange closes, open errors reset `dbPromise`, `run()` rejects on error/abort. **Defects:** no `db.onclose`, so after DevTools "Clear site data" or eviction every call fails until reload (db.js:51); a pending 250 ms settings save can re-create the DB in the middle of Reset (app.js:488). Low note: a blocked `deleteDatabase` reuses the "older version" banner text (not changed) |
| 31 | Atlas → Wren + Sable | UI states against `states-of-this-app.md` | review | **Defects:** (a) when the worker fails while an analysis is pending, the analyze `catch` overwrites the "Could not start OpenCV.js" banner, which loses its **Try again** button (red pill with no way out, app.js:254); (b) `hideBannerIf()` hides *any* banner when OpenCV turns ready, e.g. the library-blocked or newer-version banner (app.js:72/100). CSS states (`[hidden]`, pill colours) OK |
| 32 | Atlas → Iris | Fix row 28: re-read `mask.data` after grabCut | owner fix | pipeline.js:91–93. No Python change needed: the twin has no GrabCut path and the algorithm is unchanged |
| 33 | Iris → Atlas → Forge | Review fix 32 for memory | cross-review | Forge ran the real `grabCutRefine` in Node against a fake cv whose heap is moved with `ArrayBuffer.transfer` (detaches old views): original 0/320 foreground px **FAIL**, fixed 320/320 **PASS**; tracker example PASS |
| 34 | Atlas → Forge | Fix row 29: close the bitmap; decode numeric exceptions via `cv.exceptionFromPtr` (guarded) | owner fix | worker:90, 103–108. Note: `exceptionFromPtr` comes from the OpenCV.js tutorial utils and is **not in the knowledge folders** (gap: Echo should add it to `knowledge/opencv-expert/docs/loading-opencv-js.md`) |
| 35 | Forge → Atlas → Iris | Review fix 34 for cv API | cross-review | Accepted: guarded by `typeof === 'number'` and a function check, so any build without it keeps the old message |
| 36 | Atlas → Ledger | Fix row 30: `db.onclose` drops the stale promise; Reset clears the settings timer | owner fix | db.js:52–54, app.js:493 |
| 37 | Ledger → Atlas → Forge | Review fix 36 | cross-review | Accepted: `onclose` only resets the promise it belongs to (never a newer one); does not fire on our own `close()` |
| 38 | Atlas → Juno | Fix row 31: banners carry a `kind`; OpenCV-ready hides only `kind='opencv'`; analyze `catch` keeps the banner while the pill is red | owner fix (app.js) | app.js:20–23, 54, 101–102, 257–258. The 30 s timeout banner still shows (restart sets the pill to loading first) |
| 39 | Juno → Atlas → Wren + Vera | Review fix 38 in Chrome | cross-review | New `tests/browser/states.test.js` (real blocked OpenCV load, real analyze, real `versionchange` from a v2 connection): original app.js 2 **FAIL**, fixed 6/6 **PASS** |
| 40 | Atlas → Vera | Re-run everything after all fixes | acceptance gate | `pipeline_check.py` PASS; db write 9/9, read 3/3, reset 2/2; flow 9/9; states 6/6; grow 320/320; tracker PASS |
| 41 | Atlas → User | Summary, commit, push to main | done | see the commit for this section |

Not fixed (low, logged): `sw.js:37` caches an opaque opencv.js response even if it was an error (Reset clears it, and the worker falls back to the 4.x URL); the min-area order differs between JS and Python (row 28); the copy for a blocked delete (row 30).

## Change 2026-11-23: four styling references instead of the dip

**Request (user):** remove the dip reference and add multiple styling references.
**How it ran (plain statement):** done in the main Claude session following each expert's role and knowledge folder, not as separate agents.

| # | From → To | What | Why | Outcome |
|---|---|---|---|---|
| 42 | User → Atlas | Remove the dip sample, add several styling references | user request | dip reference **and** its attempt removed (an attempt without its reference can't be scored) |
| 43 | Atlas → Rosa | Choose styling poses | domain | four shine poses: high arm, hand on hip, arms framing, lean & sweep (reference + attempt each) |
| 44 | Rosa → Atlas → Iris | Generate the 8 sample photos | samples | `tests/make_samples.py` |
| 45 | Iris → Atlas | `matchShapes` fails on the new set: same hand-on-hip pose 8.05, two different poses 0.32; RESULT: FAIL | measured | Hu moments 5–7 flip sign on thin limbs; first four Hu moments also not separable |
| 46 | Atlas → Iris | Find a measure that separates poses | review rejection | aligned-silhouette overlap (height + centroid aligned, filled, dilated 9 px, IoU): same 0.71–0.83, different 0.27–0.48 |
| 47 | Rosa → Atlas → Iris | "A 100 % for a pose that isn't identical feels wrong" | calibration | full marks at overlap 0.90 → same 75–92 %, different ≤ 43 %; PASS |
| 48 | Iris → Atlas → Forge | Same change in `js/pipeline.js` | Python/JS parity rule | every new Mat tracked (scaled contour, MatVector, mask, hierarchy, kernel, dilated, and/or); `node --check` OK |
| 49 | Iris → Atlas → Juno | Ghost outline must use the same alignment as the score | consistency | ghost aligned on the polygon centroid; JS centroid = OpenCV m10/m00 (3.2222 on a test L-shape) |
| 50 | Atlas → Juno + Harbor | 8 sample buttons, datalist names; service-worker cache list (cache bumped to v2) | UI + offline | `index.html`, `sw.js` |
| 51 | Atlas → Vera | Re-run everything | acceptance gate | pipeline PASS; db 9/9, 3/3, 2/2; flow 9/9 (score 83); states 6/6; screenshot checked |
| 52 | Atlas → Quill + Echo | README, How it works, docs/01, docs/06, knowledge notes, roster/skills regenerated | docs | done |

## Change 2026-11-23: from salsa to 16 ballet poses

**Requests (user):** "update the app instead of salsa to ballet dance poses", then "add at least 15 ballet poses".
**How it ran (plain statement):** done in the main Claude session following each expert's role and knowledge folder, not as separate agents.

| # | From → To | What | Why | Outcome |
|---|---|---|---|---|
| 53 | User → Atlas | Salsa → ballet | user request | app renamed **Ballet Pose Matcher** |
| 54 | Atlas → Echo | Replace the salsa coach with a ballet coach | domain change | agent `ballet-coach` (Margot, sonnet), skill `ballet-pose-coaching`, `knowledge/ballet-coach/`; old salsa agent and skill removed; roster/brains regenerated |
| 55 | Atlas → Margot | Choose the poses | domain | 16 poses: arabesque, penché, attitude derrière/devant, développé devant, à la seconde, écarté, retiré, first bras bas, fifth en haut, second plié, tendu devant/à la seconde, fourth croisé, grand jeté, révérence |
| 56 | Margot → Atlas → Iris | Draw them with a tutu | samples | `tests/make_samples.py` → 32 photos |
| 57 | Margot → Atlas → Iris | Review: attitude's raised arm "looks like an antenna"; attitude devant "looks like marching"; révérence "looks like falling", then "a stride" | visual review | arm curved over the head; shin reaching forward; révérence redrawn as a bow with the back foot pointed |
| 58 | Iris → Atlas → Vera | "Every different pair ≤ 55 %" is the wrong test for 16 real positions (first vs fifth *should* look alike) | test design | test changed to **recognition**: each attempt's best match is its own pose, ≥ 60 %, ≥ 10 points ahead → 16/16 PASS (margins ≥ 18) |
| 59 | Atlas → Iris + Forge | Pose recognition | feature | `analyzeShape(..., candidates)` scores the same outline against every library pose (all Mats tracked); returns `ranking` |
| 60 | Atlas → Wren + Juno + Sable | 16 poses don't fit 8 buttons | UI | scrollable gallery generated from one `POSES` list; **Add all 16 poses to my library**; opening an attempt auto-selects its pose; "Looks most like" box; rose-and-lilac palette |
| 61 | Atlas → Ledger | Database for the new app | storage | new name `balletposes` (salsa data is not carried over); service-worker cache `ballet-poses-v4` lists all 32 photos |
| 62 | Atlas → Vera | Test everything | acceptance gate | pipeline 16/16; db 9/9, 3/3, 2/2; flow 12/12; states 6/6; new gallery test 8/8 |
| 63 | Atlas → Quill + Echo | README, How it works, docs/01, docs/06, knowledge | docs | done |

## Change 2026-12-10: decorative ballet slippers

**Request (user):** "Add ballet slippers", clarified as decoration: a small original inline-SVG pair of satin flat slippers with ribbons, in the header and/or the empty states; purely visual.
**How it ran (plain statement):** done in one Atlas session following each expert's role and knowledge folder, not as separate agents (no agent-spawning tool was available). Reviews below are role-based checks done in that session, recorded as such.

| # | From → To | What | Why | Outcome |
|---|---|---|---|---|
| 64 | User → Atlas | Decorative ballet slippers | user request | scope fixed: no change to pipeline, worker, scoring, IndexedDB or test set |
| 65 | Atlas → Wren | Where the slippers go | flow and states | header next to the brand (all 3 pages), empty Result stage, empty Library (both tabs); not in "Opening library…", the library error or "No dancer found"; decorative only, `aria-hidden="true"` + `focusable="false"` |
| 66 | Atlas → Sable | Draw and style them | visual | original drawing: one `<symbol id="slippers">` per page (pale satin, rose seams, lining, drawstring bow, sheen, rose→lilac ribbons); colours are `--slp-*` tokens with dark-mode values; only motion is a 0.2 s fade-in on the empty states, turned off by the existing `prefers-reduced-motion` rule. First draft "read as two pills" → redrawn as a three-quarter view with a visible lining |
| 67 | Sable → Atlas → Juno | Markup and empty-state toggle | markup | `index.html`, `how-it-works.html`, `resources.html`; `js/app.js` toggles `#lib-art` with `#lib-state` (a `<div>` wrapper, since `.hidden` is not a property of SVG elements) |
| 68 | Juno → Atlas → Wren | Review at 390 px | review | rejected: header grew from 2 lines (69 px) to 3 (93 px) → header slippers hidden ≤ 520 px (phones keep them in the empty states); header back to 69 px. Also `.lib-art + .hint` centred "Opening library…" → limited to `:not([hidden])` |
| 69 | Atlas → Forge + Harbor | Offline cache | HTML/CSS/JS changed | `sw.js` cache `ballet-poses-v5` → `v6`; no new files to list |
| 70 | Atlas → Vera | Acceptance gate | tests | pipeline RESULT: PASS (16/16); db 9/9, 3/3, 2/2 and states 6/6 via `cdp.mjs`; flow 12/12 and gallery 8/8 via Playwright Chromium with docs.opencv.org served from a local OpenCV.js 4.10 (sandbox cannot reach it); no console errors on index, how-it-works, resources (light/dark, 1280/390); reduced motion → `animation-name: none`; screenshots checked |

## Change 2026-12-10: 24 poses and levels of training

**Request (user):** "add more ballet poses to the app and create levels of training". Clarified: about 8 more classical poses (16 → 24) that recognition still tells apart; Beginner / Intermediate / Advanced (8 each) with a rising pass mark and a pass verdict on the result; Intermediate and Advanced unlock after enough passes in the level before, saved on her device; locked levels stay visible, greyed, with what unlocks them; a clearly labelled "Unlock all levels" teacher switch; test set regenerated for all poses, evaluation shown by level and by condition; no pipeline tuning.
**How it ran (plain statement):** done in one Atlas session following each expert's role and knowledge folder, not as separate agents (no agent-spawning tool was available). The reviews below are role-based checks done in that session and are recorded as such.

| # | From → To | What | Why | Outcome |
|---|---|---|---|---|
| 71 | User → Atlas | 24 poses + levels of training + honest evaluation | user request | plan: Wave 1 Margot (poses, levels) ∥ Iris (recognition check, pass-mark data) ∥ Ledger (storage design); Wave 2 Juno + Wren + Sable (gallery levels) ∥ Forge + Harbor (`sw.js`) ∥ Vera (tests); Wave 3 reviews + real-browser evaluation; Wave 4 Quill + Echo docs |
| 72 | Atlas → Margot | Choose 8 poses with distinct silhouettes; group all 24 into levels | domain | grand plié in first, tendu derrière, sous-sus, cambré back, port de bras forward, arabesque allongée, cabriole devant, pas de chat; Beginner = positions/pliés/tendus, Intermediate = retiré, port de bras, first extensions, révérence, Advanced = 90°+ extensions, penché, jumps |
| 73 | Margot → Atlas → Iris | Draw them in `tests/make_samples.py` (same tutu silhouettes), add `LEVELS` | samples | 48 sample photos; first draft 24/24 recognised |
| 74 | Iris → Atlas → Margot | Contact sheet for a visual review | visual check | rejected 4: grand plié "looks like sitting on the floor" (shins too flat), pas de chat "a squat landing", allongée arms "reach up instead of long", cabriole too reclined → redrawn; pas de chat accepted with the note "feet could be drawn further under" |
| 75 | Iris → Atlas → Vera | `tests/pipeline_check.py` on 24 poses | recognition gate | RESULT: PASS 24/24, own 66–94 %, margin ≥ 19 (tendu à la seconde); **no pipeline or score change**, so `js/pipeline.js` untouched |
| 76 | Iris + Margot → Atlas → Juno | Pass marks 65 / 70 / 80 % and unlock 5 of 8 | data | 65 % is just above the highest wrong-pose score on the samples (first vs fifth, 64 %); sample attempts then pass 8/8, 7/8, 5/8, so both outcomes are demonstrable |
| 77 | Atlas → Ledger | Where progress lives | storage | derived from the existing `attempts` store (`refName` + `score`, matched to gallery pose names, so attempts from before levels count); `level` and `unlockAll` are fields in the existing `settings` row; no new store or index → no `onupgradeneeded` change, `DB_VERSION` stays 1, existing data untouched |
| 78 | Atlas → Wren + Sable + Juno | Gallery levels UI and the result verdict | UI | level tabs (name + n/8, lock on locked levels), a tab panel per level, greyed cards with disabled buttons and a dashed "Pass 5 of the 8 Beginner poses at 65% or more to unlock: 3 of 5 so far" note, "✓ best %" on passed poses, **Unlock all levels (teacher / preview)** switch, "Passed · Beginner pass mark 65%" / "Not passed yet · … N points to go" under the score, an "Intermediate unlocked!" banner, a note when saving attempts is off; `index.html`, `js/app.js`, `css/app.css` |
| 79 | Atlas → Forge + Harbor | Offline cache | 16 new photos + changed files | `sw.js` lists all 48 sample photos; cache `ballet-poses-v6` → `v7` |
| 80 | Atlas → Iris | Test set for all poses | honest evaluation | `tests/make_testset.py` → 48 photos (24 sloppy + 6 each mirrored/busy/dim/tilted), `level` per photo and `levels` in the manifest; `js/evaluate.js` adds "By level of training", counts poses from the manifest; `how-it-works.html` text updated |
| 81 | Juno → Atlas → Wren | Review at 1280 / 390 px with real OpenCV | review | rejected: (a) at 1280 the card is narrow and the **Advanced tab was clipped**; (b) the 470 px nested scroll box cut off the last row and **reset to the top on every re-render** (the gallery re-renders after each save) → tabs stacked (name over "🔒 n/8"), nested scroll removed, scroll position and focus kept across re-renders; then "🔒 0/8 passed" wrapped to 3 lines → shortened to "🔒 0/8" (screen readers still hear "locked, 0 of 8 passed") |
| 82 | Vera → Atlas → Juno | Unlock banner missing in the real run | bug | the 5 s `setTimeout(hideBanner)` from "Added 24 poses" hid whatever banner was showing, including "Intermediate unlocked!" → timed hides now hide only their own banner (`autoHideBanner`); regression check added and shown to FAIL with the guard disabled, PASS with it |
| 83 | Vera → Atlas → Quill | How it works: the two picked failures showed blank tiles in the 48-photo grid | bug (existed before this change) | `appendChild(r.canvas)` moved the canvas into the failure box → the failure box now gets a copy |
| 84 | Forge → Atlas → Iris | Memory review | review | no new `cv.*` allocations (pipeline and worker unchanged); real run: "Mats still in memory: 0" after each of 24 attempts and 24 "Add all" analyses |
| 85 | Atlas → Vera | Acceptance gate | tests | pipeline RESULT: PASS 24/24; db 9/9, 3/3, 2/2; states 6/6; flow 15/15; gallery 9/9; new levels 20/20 + levels-reload 5/5 after a browser restart (cdp.mjs, google-chrome); real OpenCV.js 4.10 in Playwright Chromium (docs.opencv.org served from the local copy): 24/24 attempts recognised as their own pose, unlock banners for Intermediate and Advanced, progress 8/8 · 7/8 · 5/8 survives reload, no console errors at 1280 and 390; evaluation **41/48 (85 %)**: Beginner 13/16, Intermediate 15/16, Advanced 13/16; sloppy 24/24, mirrored 5/6, busy 0/6, dim 6/6, tilted 6/6 |
| 86 | Atlas → Quill + Echo + Margot | Docs | docs | README (levels section, test set, last run), `docs/01`, `docs/06`, `docs/07`, `docs/README.md`, `resources.html` (ABT ballet dictionary), `js/db.js` header, `knowledge/ballet-coach/docs/ballet-poses.md`, `knowledge/ux-designer-apple-hig/examples/flow.md`. `CLAUDE.md` still says "16" in two lines: left for the user (agents may not edit it) |
| 87 | Atlas → Sable + Juno | "Pointe & Blush" restyle (commit 0c766a4) | design | blush/plum/rose/gold theme, Cormorant Garamond + Jost self-hosted in `fonts/` (OFL), hero with line-drawn arabesque, plum Result stage, arch-topped pose photos; no IDs or app logic changed; `sw.js` cache v8; tests: pipeline PASS, db 9/9, flow, gallery, states, levels + levels-reload all PASS, no overflow at 390 px. Also published on GitHub Pages (`gh-pages` branch) |

## Change 2026-12-11: remove noise and select only the person

**Request (user):** "Improve the computer vision to remove the noise and select only the person in the picture and not the objects around the person." Classical OpenCV.js in the worker (no model download); `js/pipeline.js` and `tests/pipeline_check.py` together; a held-out set the pipeline is never tuned on, results before and after on both sets; How it works still shows two real failures.
**How it ran (plain statement):** done in one Atlas session following each expert's role and knowledge folder, not as separate agents (no agent-spawning tool was available). The reviews below are role-based checks done in that session and are recorded as such.

| # | From → To | What | Why | Outcome |
|---|---|---|---|---|
| 88 | User → Atlas | Noise removal + person selection, honest evaluation | user request | plan: Wave 0 Vera + Margot held-out set (frozen before any code change); Wave 1 Iris + Vera baseline harness; Wave 2 Iris pipeline (JS + Python twin); Wave 3 Forge memory review ∥ Vera tests ∥ Juno + Wren evaluation page; Wave 4 Quill docs, Harbor/Forge `sw.js` |
| 89 | Atlas → Vera + Margot | Held-out set `tests/make_heldout.py` → `testset/heldout/` | must exist before tuning | 48 photos, new seeds/positions/sizes: 24 busy rooms in four layouts (armchair + lamp, bookshelf + plant, dining chair as dark as the leotard + window, low sofa nearly as dark + TV), 8 noisy-dim, 8 specks, 8 busy-dim. Margot's contact-sheet check: rooms read as a real living room, dancer touches furniture in several photos. Frozen |
| 90 | Vera → Atlas → Iris | Baseline: `tests/evaluate_testset.py` (Python twin of `js/evaluate.js`) | before numbers | original 41/48 (busy 0/6), reproduces the browser's 41/48 and the same 7 misses; held-out 24/48 (busy 4/24, busy-dim 4/8, noisy-dim 8/8, specks 8/8) |
| 91 | Atlas → Iris | Pipeline change, tuned only on `samples/` + original 48 | owner | step 0 `GaussianBlur` → `medianBlur(5)`; step 4 `connectedComponentsWithStats`: drop blobs < 0.2 %, score area × centrality × 0.25 if touching left/right/top edge; step 5 if the winner touches the edge, Otsu on the gray values inside it (`otsuMasked`), split if class means differ ≥ 30, keep the best piece free of the edge; overlay tinted from the person mask only. Parameters set once, not iterated. pipeline_check RESULT: PASS 24/24 (own 66–94 %, margin ≥ 18); original 47/48 (busy 6/6). Rejected: automatic GrabCut (0.76–1.05 s/photo in the browser), large-kernel opening (a real torso is as thick as furniture relative to height) |
| 92 | Iris → Atlas → Vera | Held-out run, after the design was frozen | report only | 34/48 (busy 12/24, busy-dim 6/8, noisy-dim 8/8, specks 8/8); remaining misses: low sofa (gap 11–23 < 30) and objects touching her but not the edge (armchair, chair, plant). No parameter changed after this run |
| 93 | Iris → Atlas → Forge | Memory review of `selectPerson` / `components` / `labelMask` | review | accepted: every new Mat tracked, typed-array views read after the last allocation; real OpenCV.js 4.10 in Chromium: 103 analyses (all 96 test photos, GrabCut on, manual 5/128/250, blank → no-shape) → max Mats alive 0, 5117 freed |
| 94 | Atlas → Juno | `js/evaluate.js` + `how-it-works.html` | page | evaluation runs both sets; failures picked across both (different conditions first); the reason uses the pipeline's new `metrics.person` (touchedEdge, split, gap) so it is true per photo; pipeline steps, techniques table and limits text updated; held-out section added |
| 95 | Juno → Atlas → Iris | Check the failure reasons against the outlines | review | Penché (held-out busy-shelf): bookshelf at the edge rejected, potted plant she leans into joined the outline → wording changed to "furniture or a plant" |
| 96 | Juno → Atlas → Wren + Sable | 390 px check | review | how-it-works was 514 px wide before (techniques table), 645 px with the new rows → `.eval-table` scrolls inside itself ≤ 600 px; a first try (`overflow-wrap: anywhere` on code) crushed the columns and was rejected; page 390 px |
| 97 | Atlas → Harbor + Forge | Offline cache | JS/CSS/HTML changed | `sw.js` cache `ballet-poses-v8` → `v9`; held-out photos are not in the app shell (fetched only by How it works) |
| 98 | Atlas → Vera | Acceptance gate | tests | pipeline RESULT: PASS 24/24; db 9/9, 3/3, 2/2; states 6/6; flow 15/15; gallery 9/9; levels 20/20 + levels-reload 5/5 (cdp.mjs, google-chrome, 0 FAIL); real browser evaluation (Playwright Chromium, docs.opencv.org served from local OpenCV.js 4.10): original 41 → **47/48**, held-out 24 → **34/48**, 132 → 164 ms and 125 → 148 ms per photo, no console errors; before/after outline in `docs/img/busy-outline-{before,after}.png` |
| 99 | Atlas → Quill + Echo | Docs | docs | README (pipeline row, techniques table, test sets, last run), `docs/01` (pipeline table, evaluation, limits, refreshed pipeline_check output), `docs/07`, `resources.html` (median filter tutorial), `knowledge/opencv-expert/docs/threshold-and-morphology.md`. Not edited (agent configuration, left for the user): `.claude/skills/opencv-js-pipeline/SKILL.md` and its source in `tools/gen_team.py` still list "GaussianBlur 5×5 … largest contour" |

### Person segmentation (2026-12-11)
**How the experts ran (plain statement):** this session had no way to start the separate expert agents (no agent-launch tool was available to the orchestrator). Atlas did each role in turn, following that agent's file, skills and knowledge folder, and logged each hand-off below. The reviews are role reviews done by the same session, not independent agents.

Plan: Wave 0 Vera baseline (before numbers) ∥ Forge spike (can tasks-vision run in the classic worker next to OpenCV.js?); Wave 1 Iris pipeline + Python twin ∥ Forge worker + sw.js ∥ Juno page; Wave 2 Vera tests + evaluation ∥ Forge memory review ∥ Wren/Sable 390 px; Wave 3 Quill + Harbor docs.

| # | From → To | What | Why | Outcome |
|---|---|---|---|---|
| 100 | User → Atlas | On a real phone photo of Angie in her living room the app outlined the TV, not her | the single Otsu cut split her dark clothes from her light face and arms; the TV was one big dark blob | plan above: MediaPipe person segmentation first, OpenCV for everything after |
| 101 | Atlas → Vera | Baseline on 254fa77 (Playwright Chromium, OpenCV.js 4.10) | before numbers | original 47/48 (162 ms), held-out 34/48 (149 ms), all brightness; matches row 98 |
| 102 | Atlas → Forge | Spike: tasks-vision in `shape.worker.js` | the worker is a classic script (`importScripts` for OpenCV.js) | npm `@mediapipe/tasks-vision` 1.3.0 ships `vision_bundle.js`, a classic IIFE (`self.Vision`): loads with `importScripts` beside OpenCV.js; only `vision_wasm_internal.{js,wasm}` needed. storage.googleapis.com is blocked in the sandbox, so the official model could not be fetched; npm `@mediapipe/selfie_segmentation` ships `selfie_segmentation.tflite` but without metadata, rejected by ImageSegmenter ("requires NormalizationOptions metadata"); with metadata added by Google's MediaPipe metadata writer (pip mediapipe 0.10.21, Python 3.11) it runs: astronaut mask correct, ~0.7 s to create, ~170 ms first segment. Test-only fixture: `tests/browser/make_model_fixture.py` |
| 103 | Atlas → Iris | Model path in `js/pipeline.js` + `tests/pipeline_check.py` | owner; a pipeline change goes into both | `selectFromPersonMask` / `person_mask_select`: probability ≥ 0.5, close + open with the clean-up kernel, drop specks, biggest blob; under 1 % → no person; `metrics.segmentation`. Parameters set once. pipeline_check part 2 feeds a synthetic probability map: 24/24 PASS |
| 104 | Atlas → Forge | Worker + service worker | owner | `loadPersonModel` (lazy, on the first photo, never throws), `segmentPerson` (CPU delegate, IMAGE mode, confidence mask copied, `result.close()`), waits ≤ 20 s then brightness; `result.ms` = model + OpenCV; `sw.js` v9 → v10, vendor files + model URL cache-first on first use |
| 105 | Atlas → Juno | Page | owner | "Find me with the person model" switch (default on), loading state ("Loading the person model (first photo only)…"), "Found by" metric, perf line, model-error banner |
| 106 | Vera → Atlas | First evaluation, first design (model sees no one → brightness) | report | real photos (astronaut, cameraman) 2/2 with the model, 0/2 brightness; synthetic sets fell to 22/48 and 23/48: the model took most drawn stick figures for people and gave rough masks |
| 107 | User (via coordinator) → Atlas | Angie's empty living-room photo + new fallback rule | an empty room must give "No dancer found", not the TV | rule changed: model ran and saw no one → "No dancer found" + tip; brightness only when the model could not load or run (labelled less reliable), by choice, or for drawn samples; synthetic sets evaluated with the brightness pipeline explicitly (`drawnSample`), real photos with the model (`?synthetic=model` kept for the report). Photo added as `testset/real/real-empty-living-room.jpg`: EXIF rotation applied and metadata removed (no GPS was present), a small framed photo of two people on the TV stand blurred (they did not consent to a public repo) |
| 108 | Atlas → Iris + Forge + Juno | Apply the rule | owner | pipeline returns `reason: 'no-person'`; worker `drawnSample`; app: gallery attempts and "Add all" references are drawn samples (brightness); Python twin: empty map → None, no map → brightness; pipeline_check RESULT: PASS |
| 109 | Atlas → Vera | `testset/real/` + new `tests/browser/segmentation_test.py` | honest evaluation | manifest: file, source, licence/consent, expected pose, hand-drawn person box, check; astronaut (NASA, public domain), cameraman (CC0), empty living room (Angie, expect no person), slot `angie-living-room.jpg`. segmentation test 18/18 |
| 110 | Forge → Atlas → Iris | Memory review of `selectFromPersonMask` and the worker | review | accepted: every new Mat tracked; 110 analyses (all paths, GrabCut, manual threshold, blank frame) → max Mats alive 0, 4981 freed, no errors |
| 111 | Juno → Atlas → Wren + Sable | Real-photo cards and the result states at 390 / 1280 px | review | rejected: a card with no outline squeezed its text into the second column → `.real-photo > div { grid-column: 3 }`, dashed slot card; then 390 px OK (scrollWidth 390 on both pages) |
| 112 | Juno → Atlas → Iris | Failure reasons per path | review | under `?synthetic=model` the "sloppy" reason blamed limb angles while the cause was the rough model mask → model-path reason used except for mirrored/tilted; "no person" reason added |
| 113 | Atlas → Vera | Acceptance gate | tests | pipeline_check RESULT: PASS; db 9/9, 3/3, 2/2; states 6/6; flow 17/17; gallery 9/9; levels 20/20 + levels-reload 5/5 (cdp.mjs, google-chrome); segmentation 18/18 (Playwright, model fixture + blocked); evaluation: synthetic (brightness) 47/48 and 34/48 unchanged, 168 / 155 ms; real (model) 3/3, blocked 0/3; `?synthetic=model` 9/48 and 11/48; no page errors |
| 114 | Atlas → Quill + Harbor | Docs | docs | How it works (finding you, steps, techniques table row Group C Lab 18, real-photos section, "what it can and can't see" no longer says it uses no deep learning), README (techniques table, last run, tests, limits, repo map), `docs/01`, `docs/02`, `docs/04`, `docs/07`, `resources.html` (MediaPipe guides, npm packages, model URL, scikit-image, NASA). Not edited (agent configuration, left for the user): `.claude/`, `knowledge/`, `tools/gen_team.py` |

