"""Generate the HELD-OUT test set: 48 photos the pipeline is never tuned on.

Written on 2026-12-11 BEFORE the noise / person-selection change to js/pipeline.js, and
frozen from then on (Vera + Margot). The pipeline was tuned only on samples/ and the
original 48-photo testset/; this set is only run to report results, before and after.

Everything differs from tests/make_testset.py: other seeds, other dancer positions and
sizes, other furniture, other noise. Four conditions, 24 poses:

  * busy (24 photos, one per pose, four room layouts cycling, six each):
      - armchair: a dark armchair at the right and a floor lamp at the left, both free-standing
      - shelf:    a bookshelf against the left edge and a dark potted plant at the right
      - chair:    a dining chair as dark as the leotard beside her, a window frame on the wall
      - sofa:     a low sofa nearly as dark as the leotard, from the left edge to behind her legs,
                  and a black TV on the wall
  * noisy-dim  (8): about 40 % of the light and heavy sensor noise (sigma 14)
  * specks     (8): a plain wall with dust (1.5 % salt-and-pepper pixels) and dark scuff marks
  * busy-dim   (8): one of the four rooms, at half the light, with sensor noise

Run:  python3 tests/make_heldout.py   (writes testset/heldout/*.jpg + manifest.json)
"""
import json, os
import numpy as np
import cv2
import make_samples as ms

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "testset", "heldout")
LAYOUTS = ["armchair", "shelf", "chair", "sofa"]
NOISY = ["noisy-dim", "specks", "busy-dim"]
DESCRIBE = {
    "busy": "Busy room, new furniture: armchair + lamp, bookshelf + plant, dark chair + window, or low sofa + TV",
    "noisy-dim": "About 40 % of the light with heavy sensor noise",
    "specks": "Plain wall with dust specks and dark scuff marks",
    "busy-dim": "One of the busy rooms at half the light, with sensor noise",
}


def room(img, layout):
    """Furniture for one layout (BGR colours; the leotard is (52, 40, 44), gray about 44)."""
    H, W = img.shape[:2]
    X = lambda f: int(W * f)
    Y = lambda f: int(H * f)
    if layout == "armchair":
        c = (62, 50, 56)                                                          # gray ~ 55
        cv2.rectangle(img, (X(0.74), Y(0.60)), (X(0.93), Y(0.84)), c, -1)         # seat + back
        cv2.rectangle(img, (X(0.71), Y(0.66)), (X(0.76), Y(0.84)), c, -1)         # arm
        cv2.rectangle(img, (X(0.91), Y(0.66)), (X(0.96), Y(0.84)), c, -1)         # arm
        cv2.line(img, (X(0.08), Y(0.30)), (X(0.08), Y(0.85)), (70, 70, 70), 8)    # lamp pole
        pts = np.array([[X(0.03), Y(0.30)], [X(0.13), Y(0.30)], [X(0.11), Y(0.22)], [X(0.05), Y(0.22)]], np.int32)
        cv2.fillPoly(img, [pts], (90, 120, 140))                                  # lamp shade
    elif layout == "shelf":
        cv2.rectangle(img, (0, Y(0.18)), (X(0.20), Y(0.86)), (60, 78, 96), -1)    # bookshelf (gray ~ 81)
        for f in (0.33, 0.48, 0.63, 0.78):
            cv2.line(img, (0, Y(f)), (X(0.20), Y(f)), (40, 52, 64), 6)            # shelves
        cv2.ellipse(img, (X(0.84), Y(0.80)), (X(0.05), Y(0.05)), 0, 0, 360, (40, 60, 120), -1)   # pot
        for a in range(-150, -20, 18):                                            # leaves, gray ~ 50
            cv2.ellipse(img, (X(0.84), Y(0.70)), (X(0.07), Y(0.025)), a, 0, 360, (40, 70, 45), -1)
    elif layout == "chair":
        c = (45, 42, 40)                                                          # gray ~ 42, as dark as her
        cv2.rectangle(img, (X(0.78), Y(0.50)), (X(0.81), Y(0.85)), c, -1)         # back leg + back
        cv2.rectangle(img, (X(0.66), Y(0.68)), (X(0.81), Y(0.71)), c, -1)         # seat
        cv2.rectangle(img, (X(0.66), Y(0.68)), (X(0.685), Y(0.85)), c, -1)        # front leg
        cv2.rectangle(img, (X(0.06), Y(0.10)), (X(0.30), Y(0.40)), (90, 90, 92), 12)   # window frame
    elif layout == "sofa":
        c = (70, 60, 66)                                                          # gray ~ 64
        cv2.rectangle(img, (0, Y(0.66)), (X(0.56), Y(0.85)), c, -1)               # seat
        cv2.rectangle(img, (0, Y(0.58)), (X(0.52), Y(0.67)), (78, 68, 74), -1)    # back
        cv2.rectangle(img, (X(0.70), Y(0.20)), (X(0.94), Y(0.36)), (30, 30, 30), -1)   # TV
    return img


def render(draw, seed, name, condition, layout=None):
    rng = np.random.default_rng(seed + 5000)
    img = ms.background(seed)
    if layout:
        img = room(img, layout)
    if condition == "specks":                                                     # scuffs before the dancer
        for _ in range(40):
            x, y = int(rng.uniform(20, ms.W - 20)), int(rng.uniform(20, ms.H * 0.85))
            cv2.circle(img, (x, y), int(rng.uniform(3, 9)), (70, 66, 68), -1)
    mask = np.zeros((ms.H, ms.W), np.uint8)
    draw(mask)
    shade = np.full_like(img, (52, 40, 44))
    m = cv2.GaussianBlur(mask, (5, 5), 0)[..., None] / 255.0
    img = img * (1 - m) + shade * m
    if condition == "noisy-dim":
        img = img * 0.40 + rng.normal(0, 14, img.shape)
    if condition == "busy-dim":
        img = img * 0.50 + rng.normal(0, 10, img.shape)
    if condition == "specks":
        dust = rng.random(img.shape[:2])
        img[dust < 0.0075] = 0
        img[dust > 1 - 0.0075] = 255
    img = cv2.GaussianBlur(np.ascontiguousarray(img), (3, 3), 0)
    cv2.imwrite(os.path.join(OUT, name), np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 85])


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for old in os.listdir(OUT):
        if old.endswith(".jpg"):
            os.remove(os.path.join(OUT, old))
    items = []
    poses = list(ms.POSES)
    for i, pose in enumerate(poses):
        rng = np.random.default_rng(7000 + i)
        jit = float(rng.uniform(-1.2, 1.2))
        s = float(rng.uniform(0.78, 0.9))
        x = int(rng.uniform(400, 500))
        layout = LAYOUTS[i % 4]
        name = f"heldout-{pose}-busy-{layout}.jpg"
        render(ms.ballet(pose, jit, s=s, x=x, y=665), 2000 + i, name, "busy", layout)
        items.append({"file": name, "pose": pose, "level": ms.LEVEL_OF[pose], "condition": "busy", "layout": layout})
        cond = NOISY[i % 3]
        lay = LAYOUTS[(i + 1) % 4] if cond == "busy-dim" else None
        jit2 = float(rng.uniform(-1.2, 1.2))
        name = f"heldout-{pose}-{cond}{'-' + lay if lay else ''}.jpg"
        render(ms.ballet(pose, jit2, s=float(rng.uniform(0.78, 0.9)), x=int(rng.uniform(400, 500)), y=665),
               3000 + i, name, cond, lay)
        items.append({"file": name, "pose": pose, "level": ms.LEVEL_OF[pose], "condition": cond, **({"layout": lay} if lay else {})})
    manifest = {
        "about": "HELD-OUT synthetic test photos (tests/make_heldout.py). Never used to tune the pipeline; "
                 "generated before the 2026-12-11 noise and person-selection change and only run to report results.",
        "conditions": DESCRIBE,
        "names": ms.NAMES,
        "levels": {k: {"name": v["name"], "pass": v["pass_mark"], "poses": v["poses"]} for k, v in ms.LEVELS.items()},
        "images": items,
    }
    with open(os.path.join(OUT, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print(f"wrote {len(items)} held-out photos to {OUT}")
