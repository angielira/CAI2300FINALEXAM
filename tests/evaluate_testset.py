"""Python twin of js/evaluate.js: recognise every labelled test photo against the 24 references.

Uses the same silhouette() and score() as tests/pipeline_check.py (the Python twin of
js/pipeline.js), so it gives the How it works numbers without a browser (the browser
numbers differ by a photo or two at most: a different JPEG decoder and resizer).

Run:  python3 tests/evaluate_testset.py            # original 48-photo set (testset/)
      python3 tests/evaluate_testset.py heldout    # held-out set (testset/heldout/), report only
"""
import json, os, sys, time
import cv2
import pipeline_check as pc

HERE = os.path.dirname(os.path.abspath(__file__))


def main(which="original"):
    base = os.path.join(HERE, "..", "testset", "heldout" if which == "heldout" else "")
    manifest = json.load(open(os.path.join(base, "manifest.json")))
    refs = {}
    for pose in manifest["names"]:
        s = pc.silhouette(cv2.imread(os.path.join(pc.SAMPLES, f"ballet-{pose}-reference.jpg")))
        if s is not None:
            refs[pose] = s
    results, ms = [], []
    for item in manifest["images"]:
        t0 = time.perf_counter()
        s = pc.silhouette(cv2.imread(os.path.join(base, item["file"])))
        ms.append((time.perf_counter() - t0) * 1000)
        if s is None:
            results.append({**item, "pred": "none", "top": 0, "own": 0}); continue
        rank = sorted(((pc.score(s, r)[0], p) for p, r in refs.items()), reverse=True)
        own = next(sc for sc, p in rank if p == item["pose"])
        results.append({**item, "pred": rank[0][1], "top": rank[0][0], "own": own})
    ok = lambda rs: sum(r["pred"] == r["pose"] for r in rs)
    n = len(results)
    print(f"{which}: {ok(results)} / {n} correct ({round(100 * ok(results) / n)} %), "
          f"silhouette {sum(ms) / n:.0f} ms per photo (Python)")
    for lvl, v in manifest["levels"].items():
        rs = [r for r in results if r["level"] == lvl]
        print(f"  level {v['name']:13s} {ok(rs)}/{len(rs)}")
    for c in manifest["conditions"]:
        rs = [r for r in results if r["condition"] == c]
        if rs:
            print(f"  condition {c:10s} {ok(rs)}/{len(rs)}")
    for r in results:
        if r["pred"] != r["pose"]:
            print(f"  MISS {r['file']:48s} read as {r['pred']:20s} {r['top']}% vs {r['own']}% own")
    return ok(results), n


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "original")
