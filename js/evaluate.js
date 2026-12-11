/* Ballet Pose Matcher: the live evaluation on the "How it works" page.
 *
 * Runs the app's real pipeline (shape.worker.js + js/pipeline.js) on two labelled sets,
 * in the visitor's own browser:
 *   - testset/manifest.json          the original 48 photos (the pipeline was tuned on these)
 *   - testset/heldout/manifest.json  48 held-out photos, never used for tuning (tests/make_heldout.py)
 *   - testset/real/manifest.json     real photos of people: is the outline the person, not an object?
 *   1. outline every reference photo (samples/ballet-<pose>-reference.jpg; 24 poses)
 *   2. recognise every test photo of both sets against all of those references
 *   3. report accuracy, by level, by condition and by path (person model or brightness),
 *      the confusions, and two real failures
 *   4. outline every real photo and check the outline against the hand-drawn person box.
 * Nothing is uploaded; the photos come from this site and stay in this tab.
 */
'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  // Two numbers kept apart (Angie's rule): synthetic drawn silhouettes are measured with the brightness
  // pipeline, real photos with the person model. The references are drawn samples, so they use
  // brightness too, exactly as "Add all poses to my library" does. ?synthetic=model runs the
  // synthetic sets through the person model instead (for the report; not the default).
  const SYNTHETIC_WITH_MODEL = new URLSearchParams(location.search).get('synthetic') === 'model';
  const DRAWN = { cleanup: 3, threshold: null, grabcut: false, drawnSample: true };
  const SYNTHETIC = SYNTHETIC_WITH_MODEL ? { cleanup: 3, threshold: null, grabcut: false, personModel: true } : DRAWN;
  const REAL = { cleanup: 3, threshold: null, grabcut: false, personModel: true };   // the app's defaults for your photos
  let refCount = 0;                                                  // how many references the run compares against

  // The reason for a failure, using how the pipeline selected the person (result.metrics.person).
  const furniture = (t, p, sel) => {
    if (!sel) return `Furniture as dark as the dancer's clothes joined her outline, and that shape looks more like ${p} than ${t}.`;
    if (!sel.touchedEdge) return `Something she touches (furniture or a plant) stands free of the edge of the frame, so the selection step saw one free-standing shape and had no reason to split it. Her outline and that object's became one shape, which looks more like ${p} than ${t}.`;
    if (sel.split === 'gap-too-small') return `Her outline joined furniture that reaches the edge of the frame. The app tried to split them with a second Otsu cut inside the shape, but the furniture is almost as dark as her leotard (the two brightness groups were only ${sel.gap} gray levels apart, under the ${30}-level rule), so they stayed one shape, which looks more like ${p} than ${t}.`;
    if (sel.split === 'no-free-piece') return `Her outline joined furniture at the edge of the frame. The second Otsu cut split the shape, but no piece came free of the edge, so the joined shape was kept, and it looks more like ${p} than ${t}.`;
    return `The furniture was split off, but what was left of her outline (her leg in front of the furniture is lost with it) looks more like ${p} than ${t}.`;
  };
  // Which way the dancer was found (result.metrics.segmentation), in words.
  const PATH_NAME = { 'person model': 'person model', brightness: 'brightness' };
  const pathOf = (seg) => (seg && seg.path === 'person model' ? 'person model' : 'brightness');
  const pathWhy = (seg) => {
    if (!seg || seg.path === 'person model') return '';
    return { 'no-person': 'the person model saw no person in it', unavailable: 'the person model could not load',
      'still-loading': 'the person model was still loading', failed: 'the person model failed on it', off: 'the person model was off',
      'drawn-sample': 'a drawn silhouette, measured with the brightness pipeline' }[seg.reason] || '';
  };
  // A failure on the person-model path: the threshold-based reasons below do not apply.
  const modelWhy = (t, p, seg) => (seg && seg.reason === 'no-person')
    ? `The person model saw no person in this drawn stick figure (its biggest person blob covered ${Math.round(((seg && seg.personArea) || 0) * 1000) / 10} % of the photo, under the 1 % rule), so the answer was “No dancer found”. That is the right behaviour for a photo with no one in it, and the reason drawn silhouettes are measured with the brightness pipeline.`
    : `The person model took this drawn figure for a person (its mask covered ${Math.round(((seg && seg.personArea) || 0) * 100)} % of the photo), so the app outlined the model's mask instead of using brightness. On a drawn stick figure that mask is a rough blob: it follows the thin limbs loosely and can take in furniture right beside her, so the outline looks more like ${p} than ${t}.`;
  const WHY = {
    mirrored: (t, p) => `The dancer faces the other way. All ${refCount} references face one direction, and the score lines silhouettes up by height and centre without flipping them, so the working leg lands on the wrong side and ${p} overlaps better than ${t}. Comparing against a mirrored copy of each reference (cv.flip) would fix this.`,
    busy: furniture,
    'busy-dim': furniture,
    dim: (t, p) => `In dim light the dancer and the wall are closer in brightness and the noise grows, so the threshold leaves ragged edges and gaps in the thin limbs, and the outline looks more like ${p}.`,
    'noisy-dim': (t, p) => `In dim light with heavy noise the dancer and the wall are closer in brightness, so the threshold leaves ragged edges and gaps in the thin limbs, and the outline looks more like ${p}.`,
    specks: (t, p) => `Dust and scuff marks on the wall survived as part of her outline, which then looks more like ${p}.`,
    tilted: (t, p) => `The phone was propped at a tilt. The comparison lines shapes up by height and centre but not by rotation, so the whole outline is turned and overlaps ${p} better than ${t}.`,
    sloppy: (t, p) => `The limbs are far from the reference angles, and ${p} has a similar overall outline, so it edges ahead. This is the honest limit of comparing whole silhouettes instead of joint angles.`,
  };

  let worker = null, nextId = 1, modelLine = '';
  const pending = new Map();
  let ready = null;

  function startWorker() {
    worker = new Worker('shape.worker.js');
    ready = new Promise((resolve, reject) => {
      worker.onmessage = (e) => {
        const m = e.data || {};
        if (m.type === 'status') {
          if (m.state === 'ready') resolve(m.version);
          if (m.state === 'error') reject(new Error(m.message));
          if (m.state === 'model-loading') { modelLine = 'Person model: loading…'; $('eval-status').textContent = 'Loading the person model…'; }
          if (m.state === 'model-ready') modelLine = `Person model: loaded in ${m.ms} ms.`;
          if (m.state === 'model-error') modelLine = `Person model: could not load (${m.message}), so every photo used brightness.`;
          return;
        }
        const p = pending.get(m.id);
        if (!p) return;
        pending.delete(m.id);
        if (m.type === 'result') p.resolve(m.result); else p.reject(new Error(m.message));
      };
    });
  }

  async function analyze(url, candidates, options) {
    const blob = await (await fetch(url)).blob();
    const bitmap = await createImageBitmap(blob);
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ type: 'analyze', id, bitmap, options, reference: null, candidates }, [bitmap]);
    });
  }

  function thumb(result) {
    const c = document.createElement('canvas');
    c.width = result.width; c.height = result.height;
    c.getContext('2d').putImageData(new ImageData(result.pixels, result.width, result.height), 0, 0);
    return c;
  }

  const pct = (a, b) => `${Math.round((100 * a) / Math.max(1, b))}%`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  async function run() {
    const status = $('eval-status');
    const btn = $('eval-run');
    btn.disabled = true;
    try {
      if (!worker) startWorker();
      status.textContent = 'Loading OpenCV.js…';
      const version = await ready;
      const manifest = await (await fetch('testset/manifest.json', { cache: 'no-cache' })).json();
      const names = manifest.names;   // the 24 poses (same in both manifests)
      const poses = Object.keys(names);

      // 1. Outline every reference, exactly as "Add all poses to my library" does.
      const candidates = [];
      for (const [i, pose] of poses.entries()) {
        status.textContent = `Outlining reference ${i + 1} of ${poses.length}…`;
        const r = await analyze(`samples/ballet-${pose}-reference.jpg`, [], DRAWN);
        if (r.ok) candidates.push({ id: pose, name: names[pose], points: r.points, aspect: r.metrics.aspect, solidity: r.metrics.solidity });
      }

      refCount = candidates.length;

      // 2. Recognise every photo of both sets.
      const sets = [];
      for (const [key, base] of [['original', 'testset/'], ['heldout', 'testset/heldout/']]) {
        const m = await (await fetch(`${base}manifest.json`, { cache: 'no-cache' })).json();
        const results = [];
        for (const [i, item] of m.images.entries()) {
          status.textContent = `${key === 'heldout' ? 'Held-out set' : 'Test set'}: recognising photo ${i + 1} of ${m.images.length}…`;
          const r = await analyze(`${base}${item.file}`, candidates, SYNTHETIC);
          const top = r.ok && r.ranking.length ? r.ranking[0] : null;
          const own = r.ok ? r.ranking.find((x) => x.id === item.pose) : null;
          results.push({
            ...item,
            set: key,
            src: `${base}${item.file}`,
            predicted: top ? top.id : 'none',
            topScore: top ? top.total : 0,
            ownScore: own ? own.total : 0,
            correct: !!top && top.id === item.pose,
            person: r.ok ? r.metrics.person : null,
            segmentation: r.segmentation || (r.metrics && r.metrics.segmentation) || null,
            ms: r.ms || 0,
            canvas: r.ok ? thumb(r) : null,
          });
        }
        sets.push({ key, manifest: m, results });
      }
      report(sets[0].results, sets[0].manifest, $('eval-results'));
      report(sets[1].results, sets[1].manifest, $('eval-heldout'));
      failures([...sets[0].results, ...sets[1].results], sets);
      window.evalSummary = sets.map((st) => ({ set: st.key, n: st.results.length, correct: st.results.filter((r) => r.correct).length,
        ms: st.results.reduce((a, r) => a + r.ms, 0) / st.results.length,
        options: SYNTHETIC_WITH_MODEL ? 'person model' : 'brightness',
        paths: st.results.reduce((a, r) => { const k = pathOf(r.segmentation); a[k] = (a[k] || 0) + 1; return a; }, {}),
        perPhoto: st.results.map((r) => ({ file: r.file, correct: r.correct, path: pathOf(r.segmentation), reason: r.segmentation && r.segmentation.reason, personArea: r.segmentation && r.segmentation.personArea, ms: Math.round(r.ms) })),
        wrong: st.results.filter((r) => !r.correct).map((r) => ({ file: r.file, pose: r.pose, condition: r.condition, predicted: r.predicted, topScore: r.topScore, ownScore: r.ownScore, person: r.person, segmentation: r.segmentation })) }));
      // 4. Real photos: is the outline the person, not an object?
      status.textContent = 'Real photos: outlining…';
      window.evalReal = await realPhotos(candidates, names);
      const total = sets.reduce((a, st) => a + st.results.length, 0);
      const real = window.evalReal || [];
      const nReal = real.filter((x) => x.ran).length;
      status.textContent = `Ran just now in your browser with OpenCV ${version}: ${total} synthetic silhouettes (48 + 48 held out) with the ${SYNTHETIC_WITH_MODEL ? 'person model (?synthetic=model)' : 'brightness pipeline'}, and ${nReal} real photo${nReal === 1 ? '' : 's'} with the person model. ${modelLine}`;
    } catch (err) {
      status.textContent = 'The evaluation could not run: ' + err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run it again';
    }
  }

  function report(results, manifest, target) {
    const names = manifest.names;
    const n = results.length;
    const right = results.filter((r) => r.correct).length;
    const avgMs = results.reduce((s, r) => s + r.ms, 0) / n;

    // Accuracy per condition: a small table of where it holds up and where it breaks.
    const conds = Object.keys(manifest.conditions);
    const rows = conds.map((c) => {
      const rs = results.filter((r) => r.condition === c);
      const ok = rs.filter((r) => r.correct).length;
      return rs.length ? `<tr><th>${esc(c)}</th><td>${esc(manifest.conditions[c])}</td><td>${ok} / ${rs.length}</td><td>${pct(ok, rs.length)}</td></tr>` : '';
    }).join('');

    // Accuracy per level of training (Beginner / Intermediate / Advanced), with each level's pass mark.
    const levels = manifest.levels || {};
    const levelRows = Object.keys(levels).map((id) => {
      const rs = results.filter((r) => r.level === id);
      const ok = rs.filter((r) => r.correct).length;
      return rs.length ? `<tr><th>${esc(levels[id].name)}</th><td>${levels[id].poses.length} poses · pass mark ${levels[id].pass}%</td><td>${ok} / ${rs.length}</td><td>${pct(ok, rs.length)}</td></tr>` : '';
    }).join('');

    // Accuracy per path: which way the dancer was found.
    const pathRows = ['person model', 'brightness'].map((k) => {
      const rs = results.filter((r) => pathOf(r.segmentation) === k);
      const ok = rs.filter((r) => r.correct).length;
      const why = k === 'brightness' ? [...new Set(rs.map((r) => pathWhy(r.segmentation)).filter(Boolean))].join('; ') : 'the model found a person';
      return `<tr><th>${esc(PATH_NAME[k])}</th><td>${esc(why || '–')}</td><td>${rs.length ? `${ok} / ${rs.length}` : '0 photos'}</td><td>${rs.length ? pct(ok, rs.length) : '–'}</td></tr>`;
    }).join('');

    const wrong = results.filter((r) => !r.correct);
    const confusions = wrong.map((r) => `<li><b>${esc(names[r.pose])}</b> (${esc(r.condition)}${levels[r.level] ? `, ${esc(levels[r.level].name)}` : ''}) → read as <b>${esc(names[r.predicted] || 'no shape found')}</b>: ${r.topScore}% vs ${r.ownScore}% for the right pose</li>`).join('');

    target.innerHTML = `
      <div class="eval-score">
        <div><b>${pct(right, n)}</b><span>accuracy over ${refCount} poses</span></div>
        <div><b>${right} / ${n}</b><span>photos recognised correctly</span></div>
        <div><b>${Math.round(avgMs)} ms</b><span>per photo, on this device</span></div>
      </div>
      ${levelRows ? `<h3>By level of training</h3>
      <table class="eval-table"><thead><tr><th>Level</th><th>What is in it</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>${levelRows}</tbody></table>` : ''}
      <h3>By path: how the dancer was found</h3>
      <table class="eval-table"><thead><tr><th>Path</th><th>Why</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>${pathRows}</tbody></table>
      <h3>By condition</h3>
      <table class="eval-table"><thead><tr><th>Condition</th><th>What is different</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>${rows}</tbody></table>
      <h3>Every mistake</h3>
      ${wrong.length ? `<ul class="eval-list">${confusions}</ul>` : '<p>No mistakes on this run.</p>'}
      <h3>All ${n} test photos</h3>
      <div class="eval-grid"></div>`;
    const grid = target.querySelector('.eval-grid');
    for (const r of results) {
      const fig = document.createElement('figure');
      fig.className = r.correct ? 'ok' : 'bad';
      if (r.canvas) fig.appendChild(r.canvas);
      fig.insertAdjacentHTML('beforeend', `<figcaption>${r.correct ? '✓' : '✗'} ${esc(names[r.pose])}<br><small>${esc(r.condition)} · read as ${esc(names[r.predicted] || 'none')} · ${esc(pathOf(r.segmentation))}</small></figcaption>`);
      grid.appendChild(fig);
    }

  }

  /** Two real failures, from different conditions where possible (original set first, then held out). */
  function failures(all, sets) {
    const wrong = all.filter((r) => !r.correct);
    const byKey = Object.fromEntries(sets.map((st) => [st.key, st.manifest]));
    const names = sets[0].manifest.names;
    const picks = [];
    for (const r of wrong) {
      if (picks.length < 2 && !picks.some((p) => p.condition === r.condition)) picks.push(r);
    }
    for (const r of wrong) if (picks.length < 2 && !picks.includes(r)) picks.push(r);
    const box = $('eval-failures');
    box.innerHTML = picks.length ? '' : '<p>No failures on this run.</p>';
    picks.forEach((r, i) => {
      const div = document.createElement('div');
      div.className = 'eval-failure card';
      const img = document.createElement('img');
      img.src = r.src;
      img.alt = `Test photo: ${names[r.pose]}, ${r.condition}`;
      div.appendChild(img);
      if (r.canvas) {                       // a copy: appendChild would move the canvas out of the grid above
        const copy = document.createElement('canvas');
        copy.width = r.canvas.width; copy.height = r.canvas.height;
        copy.getContext('2d').drawImage(r.canvas, 0, 0);
        div.appendChild(copy);
      }
      const comparison = ['mirrored', 'tilted', 'sloppy'].includes(r.condition);   // reasons about the comparison, true on either path
      let why;
      if (pathOf(r.segmentation) === 'person model' && (!['mirrored', 'tilted'].includes(r.condition) || r.segmentation.reason === 'no-person')) why = modelWhy(names[r.pose], names[r.predicted] || 'nothing', r.segmentation);
      else {
        why = (WHY[r.condition] || WHY.sloppy)(names[r.pose], names[r.predicted] || 'nothing', r.person);
        const pw = pathWhy(r.segmentation);
        if (pw && !comparison && r.segmentation.reason !== 'drawn-sample') why = `${pw[0].toUpperCase()}${pw.slice(1)}, so the brightness path ran. ${why}`;
      }
      const setName = r.set === 'heldout' ? 'held-out set' : 'test set';
      div.insertAdjacentHTML('beforeend', `<div><h3>Failure ${i + 1}: ${esc(names[r.pose])}, read as ${esc(names[r.predicted] || 'no shape')}</h3>
        <p class="muted">${esc(setName)} · ${esc(byKey[r.set].conditions[r.condition])} · found by ${esc(pathOf(r.segmentation))} · scored ${r.topScore}% for the wrong pose, ${r.ownScore}% for the right one.</p>
        <p><b>Why:</b> ${esc(why)}</p></div>`);
      box.appendChild(div);
    });
  }

  /** Bounding box and centre of mass of an outline (x0,y0,x1,y1,… points), as fractions of the photo. */
  function outlineBox(points, w, h) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, a = 0, cx = 0, cy = 0;
    const n = points.length / 2;
    for (let i = 0; i < n; i++) {
      const x = points[2 * i], y = points[2 * i + 1];
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      const xn = points[2 * ((i + 1) % n)], yn = points[2 * ((i + 1) % n) + 1];
      const cross = x * yn - xn * y;                     // shoelace formula: polygon area and centroid
      a += cross; cx += (x + xn) * cross; cy += (y + yn) * cross;
    }
    return { box: [x0 / w, y0 / h, x1 / w, y1 / h], centre: [cx / (3 * a) / w, cy / (3 * a) / h] };
  }
  function iou(a, b) {
    const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const inter = ix * iy, area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
    return inter / Math.max(1e-9, area(a) + area(b) - inter);
  }

  /** Real photos (testset/real/manifest.json): the check is "the outline is the person, not an object". */
  async function realPhotos(candidates, names) {
    const box = $('eval-real');
    if (!box) return [];
    let m;
    try { m = await (await fetch('testset/real/manifest.json', { cache: 'no-cache' })).json(); } catch (e) { box.innerHTML = '<p class="muted">No real-photo manifest found.</p>'; return []; }
    const out = [];
    box.innerHTML = '';
    for (const item of m.images) {
      const div = document.createElement('div');
      div.className = 'eval-failure card real-photo';
      box.appendChild(div);
      if (item.status === 'awaiting-photo') {
        div.classList.add('slot');
        div.innerHTML = `<div><h3>${esc(item.title)}</h3><p class="muted">Waiting for the photo: <code>testset/real/${esc(item.file)}</code>. ${esc(item.consent || '')}</p><p><b>Check when it arrives:</b> ${esc(item.check)}</p></div>`;
        out.push({ file: item.file, ran: false, status: item.status });
        continue;
      }
      const r = await analyze(`testset/real/${item.file}`, candidates, REAL);
      const img = document.createElement('img');
      img.src = `testset/real/${item.file}`; img.alt = item.title;
      div.appendChild(img);
      if (r.ok) div.appendChild(thumb(r));
      let pass = false, detail = 'no outline found';
      const seg = r.ok ? r.metrics.segmentation : r.segmentation;
      if (item.expect === 'no-person') {
        // Correct answer: "No dancer found" from the person model, not an outline of the TV or a chair.
        pass = !r.ok && r.reason === 'no-person';
        detail = r.ok ? 'an outline was drawn, but there is no one in this photo' : (r.reason === 'no-person' ? `“No dancer found” (the model's biggest person blob covered ${Math.round(((seg && seg.personArea) || 0) * 1000) / 10} % of the photo, under the 1 % rule)` : 'no outline found, but not because the person model saw no one');
        if (r.ok) {
          const o = outlineBox(r.points, r.width, r.height);
          detail += `; it covers x ${o.box[0].toFixed(2)}–${o.box[2].toFixed(2)}, y ${o.box[1].toFixed(2)}–${o.box[3].toFixed(2)} of the photo`;
        }
        out.push({ file: item.file, ran: true, expect: 'no-person', pass, ok: !!r.ok, path: pathOf(seg), reason: seg && seg.reason, personArea: seg && seg.personArea, ms: Math.round(r.ms) });
      } else if (r.ok) {
        const o = outlineBox(r.points, r.width, r.height);
        const pb = item.personBox;
        const score = iou(o.box, pb);
        const inside = o.centre[0] >= pb[0] && o.centre[0] <= pb[2] && o.centre[1] >= pb[1] && o.centre[1] <= pb[3];
        pass = score >= m.iouPass && inside;
        detail = `outline box vs person box IoU ${score.toFixed(2)} (pass ≥ ${m.iouPass}), centre ${inside ? 'inside' : 'outside'} the person box`;
        out.push({ file: item.file, ran: true, pass, iou: Math.round(score * 100) / 100, inside, path: pathOf(r.metrics.segmentation),
          reason: r.metrics.segmentation.reason, personArea: r.metrics.segmentation.personArea, ms: Math.round(r.ms), top: r.ranking[0] && r.ranking[0].id });
      } else {
        out.push({ file: item.file, ran: true, pass: false, path: pathOf(seg), reason: seg && seg.reason, ms: Math.round(r.ms) });
      }
      const top = r.ok && r.ranking.length ? r.ranking[0] : null;
      const poseLine = item.expect === 'no-person' ? 'Expected: no dancer (an empty room).' : item.expectedPose
        ? `Expected pose: ${esc(names[item.expectedPose] || item.expectedPose)}; read as ${esc(top ? names[top.id] || top.id : 'nothing')}.`
        : `Not a ballet pose (no expected pose); closest library pose: ${esc(top ? names[top.id] || top.id : 'none')}.`;
      div.insertAdjacentHTML('beforeend', `<div><h3>${pass ? '✓' : '✗'} ${esc(item.title)}</h3>
        <p class="muted">${esc(item.source)} · ${esc(item.licence)}</p>
        <p><b>${esc(item.check)}:</b> ${pass ? 'yes' : 'no'} (${esc(detail)}). Path: ${esc(pathOf(seg))}${pathWhy(seg) ? ` (${esc(pathWhy(seg))}; less reliable)` : ''}.</p>
        <p>${poseLine} ${esc(item.objects ? `Objects in the photo: ${item.objects}.` : '')}</p></div>`);
    }
    return out;
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('eval-run').addEventListener('click', run);
    run();
  });
})();
