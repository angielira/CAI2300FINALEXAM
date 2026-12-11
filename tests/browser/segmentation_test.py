"""Person segmentation: the model path, "no dancer found", and the fallback, in the real app.

Runs index.html in Playwright Chromium with real OpenCV.js and the real worker. Network rules:
  docs.opencv.org/**                      -> a local opencv.js (OPENCV_JS, default the path below)
  storage.googleapis.com/mediapipe-models -> MODEL_FIXTURE (tests/browser/make_model_fixture.py), or
                                             blocked, to test the fallback
If MODEL_FIXTURE does not exist, the model checks are reported SKIP (never PASS) and only the
fallback checks run.
Run (server on 8765):  python3 tests/browser/segmentation_test.py
"""
import os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
BASE = os.environ.get("BASE", "http://127.0.0.1:8765/")
OPENCV_JS = os.environ.get("OPENCV_JS", "/tmp/vend/node_modules/@techstark/opencv-js/dist/opencv.js")
MODEL_FIXTURE = os.environ.get("MODEL_FIXTURE", os.path.join(HERE, "fixtures", "selfie_segmentation_with_metadata.tflite"))
SHOTS = os.environ.get("SHOTS")            # optional folder for screenshots of the outlines
REAL = os.path.join(ROOT, "testset", "real")
results = []

def check(name, ok, detail=""):
    results.append(("PASS" if ok else "FAIL") + f" {name}" + (f"  ({detail})" if detail else ""))

def skip(name, why):
    results.append(f"SKIP {name}  ({why})")

def open_app(b, model):
    ctx = b.new_context(viewport={"width": 1280, "height": 1000}, service_workers="block")
    ctx.route("https://docs.opencv.org/**", lambda r: r.fulfill(path=OPENCV_JS, content_type="application/javascript"))
    hits = []
    def route_model(r):
        hits.append(r.request.url)
        if model:
            r.fulfill(path=MODEL_FIXTURE, content_type="application/octet-stream", headers={"access-control-allow-origin": "*"})
        else:
            r.abort()
    ctx.route("https://storage.googleapis.com/mediapipe-models/**", route_model)
    # Record every status-pill and working-overlay text, to prove the loading state was shown.
    ctx.add_init_script("""window.__seen = [];
      new MutationObserver(() => { for (const id of ['status-text', 'working-text']) { const e = document.getElementById(id);
        if (e && !window.__seen.includes(e.textContent)) window.__seen.push(e.textContent); } })
        .observe(document, { subtree: true, childList: true, characterData: true });""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(BASE + "index.html")
    pg.wait_for_function("/ready/.test(document.getElementById('status').className)", timeout=180000)
    pg.evaluate("window.__ballet.state.settings.autosave = false")
    return ctx, pg, hits, errs

def run_photo(pg, path):
    pg.evaluate("window.__done = false; window.__n = (window.__n || 0) + 1")
    before = pg.evaluate("document.getElementById('perf').textContent")
    pg.set_input_files("#file", path)
    pg.wait_for_function("(b) => !window.__ballet.state.busy && document.getElementById('perf').textContent !== b", arg=before, timeout=90000)
    return {
        "foundBy": pg.evaluate("[...document.querySelectorAll('#metrics div')].find(d => d.querySelector('dt').textContent === 'Found by')?.querySelector('dd').textContent || ''"),
        "metricsHidden": pg.evaluate("document.getElementById('metrics').hidden"),
        "empty": pg.evaluate("document.getElementById('empty').hidden ? '' : document.getElementById('empty').textContent"),
        "perf": pg.evaluate("document.getElementById('perf').textContent"),
        "points": pg.evaluate("window.__ballet.state.last ? Array.from(window.__ballet.state.last.points) : null"),
        "size": pg.evaluate("window.__ballet.state.last ? [window.__ballet.state.last.width, window.__ballet.state.last.height] : null"),
    }

def box_iou(points, size, pb):
    xs, ys = points[0::2], points[1::2]
    a = [min(xs) / size[0], min(ys) / size[1], max(xs) / size[0], max(ys) / size[1]]
    ix = max(0, min(a[2], pb[2]) - max(a[0], pb[0])); iy = max(0, min(a[3], pb[3]) - max(a[1], pb[1]))
    inter = ix * iy
    return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (pb[2] - pb[0]) * (pb[3] - pb[1]) - inter)

def shot(pg, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        pg.locator("#stage").screenshot(path=os.path.join(SHOTS, name))

with sync_playwright() as p:
    b = p.chromium.launch()
    astronaut = os.path.join(REAL, "real-astronaut-eileen-collins.jpg")
    camera = os.path.join(REAL, "real-cameraman-tripod.jpg")
    empty = os.path.join(REAL, "real-empty-living-room.jpg")

    # 1. The person model path (needs the offline model fixture).
    if not os.path.exists(MODEL_FIXTURE):
        skip("person model path", f"no model fixture at {MODEL_FIXTURE}; run tests/browser/make_model_fixture.py")
    else:
        ctx, pg, hits, errs = open_app(b, model=True)
        r = run_photo(pg, astronaut)
        seen = pg.evaluate("window.__seen")
        check("model loads lazily, on the first photo, from Google's model URL", len(hits) == 1 and "selfie_segmenter.tflite" in hits[0], hits[0] if hits else "no request")
        check("loading state shown while the model loads", any("person model" in s.lower() and "loading" in s.lower() for s in seen), " | ".join(s for s in seen if "model" in s.lower()))
        check("astronaut: found by the person model", r["foundBy"] == "Person model (AI)", r["foundBy"])
        check("astronaut: the outline is the person (IoU >= 0.5 with the hand-drawn box)", r["points"] and box_iou(r["points"], r["size"], [0.02, 0.02, 0.74, 1.0]) >= 0.5,
              f"IoU {box_iou(r['points'], r['size'], [0.02, 0.02, 0.74, 1.0]):.2f}" if r["points"] else "no outline")
        check("perf line names both steps and 0 Mats", "Person model" in r["perf"] and "Mats still in memory: 0" in r["perf"], r["perf"])
        shot(pg, "model-astronaut.png")
        r = run_photo(pg, camera)
        check("cameraman: the outline is the person, not the tripod", r["points"] and box_iou(r["points"], r["size"], [0.0, 0.12, 0.65, 1.0]) >= 0.5,
              f"IoU {box_iou(r['points'], r['size'], [0.0, 0.12, 0.65, 1.0]):.2f}" if r["points"] else "no outline")
        shot(pg, "model-cameraman.png")
        r = run_photo(pg, empty)
        check("empty living room: No dancer found (model ran, no fallback to the TV)", "No dancer found" in r["empty"] and "person model saw no one" in r["empty"] and r["metricsHidden"], r["empty"][:90])
        check("empty living room: tip says stand in the frame, whole body visible", "whole body visible" in r["empty"])
        check("empty living room: the path is named", "Person model (AI) · no person seen" in r["perf"], r["perf"])
        shot(pg, "model-empty-room.png")
        pg.click('.sample[data-src="samples/ballet-first-bras-bas-attempt.jpg"]')   # a Beginner pose: always open
        pg.wait_for_function("!window.__ballet.state.busy && /drawn sample/.test(document.getElementById('perf').textContent)", timeout=60000)
        check("a drawn sample uses the brightness pipeline", "Brightness · drawn sample" in pg.evaluate("document.getElementById('perf').textContent"))
        pg.click("label:has(#personModel)")   # switch the model off (re-runs the current photo), then a new photo
        pg.wait_for_timeout(300)
        pg.wait_for_function("!window.__ballet.state.busy", timeout=60000)
        r = run_photo(pg, astronaut)
        check("model switched off: brightness, labelled less reliable", r["foundBy"].startswith("Brightness (less reliable) · model off"), r["foundBy"])
        pg.click("label:has(#personModel)")
        pg.wait_for_timeout(300)
        pg.wait_for_function("!window.__ballet.state.busy", timeout=60000)
        check("no page errors (model run)", not errs, "; ".join(errs))
        ctx.close()

    # 2. The fallback: the model cannot load (blocked), so brightness runs, labelled less reliable.
    ctx, pg, hits, errs = open_app(b, model=False)
    r = run_photo(pg, astronaut)
    banner = pg.evaluate("document.getElementById('banner').hidden ? '' : document.getElementById('banner').textContent")
    check("model blocked: a result is still given (fallback)", not r["metricsHidden"], r["empty"][:60])
    check("model blocked: labelled 'Brightness (less reliable) · model could not load'", r["foundBy"] == "Brightness (less reliable) · model could not load", r["foundBy"])
    check("model blocked: banner says the person model could not load", "person model could not load" in banner, banner[:80])
    check("model blocked: Mats still in memory 0", "Mats still in memory: 0" in r["perf"], r["perf"])
    shot(pg, "blocked-astronaut.png")
    r = run_photo(pg, empty)
    check("model blocked: the empty room is analysed by brightness (and labelled so)", "Brightness (less reliable)" in (r["foundBy"] or r["perf"]), r["foundBy"] or r["perf"])
    shot(pg, "blocked-empty-room.png")
    check("no page errors (fallback run)", not errs, "; ".join(errs))
    ctx.close()
    b.close()

print("\n".join(results))
fails = [x for x in results if x.startswith("FAIL")]
print(f"\nRESULT: {'FAIL' if fails else 'PASS'} ({sum(x.startswith('PASS') for x in results)} pass, {len(fails)} fail, {sum(x.startswith('SKIP') for x in results)} skip)")
sys.exit(1 if fails else 0)
