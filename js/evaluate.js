/* Ballet Pose Matcher: the live evaluation on the "How it works" page.
 *
 * Runs the app's real pipeline (shape.worker.js + js/pipeline.js) on the labelled
 * test set in testset/manifest.json, in the visitor's own browser:
 *   1. outline every reference photo listed in the manifest (samples/ballet-<pose>-reference.jpg; 24 poses)
 *   2. recognise every test photo against all of those references
 *   3. report accuracy, accuracy per level of training and per condition, the confusions, and two failures.
 * Nothing is uploaded; the photos come from this site and stay in this tab.
 */
'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const OPTIONS = { cleanup: 3, threshold: null, grabcut: false };   // the app's defaults
  let refCount = 0;                                                  // how many references the run compares against

  const WHY = {
    mirrored: (t, p) => `The dancer faces the other way. All ${refCount} references face one direction, and the score lines silhouettes up by height and centre without flipping them, so the working leg lands on the wrong side and ${p} overlaps better than ${t}. Comparing against a mirrored copy of each reference (cv.flip) would fix this.`,
    busy: (t, p) => `The sofa, picture frame and door frame are as dark as the dancer's clothes, so Otsu's threshold puts them in the same group as her. The sofa touches her, so the largest outline is dancer and furniture joined into one shape, and that shape looks more like ${p} than ${t}. A plain wall works; on a busy wall, a single brightness cut cannot tell a dancer from a sofa.`,
    dim: (t, p) => `In dim light the dancer and the wall are closer in brightness and the noise grows, so the threshold leaves ragged edges and gaps in the thin limbs, and the outline looks more like ${p}.`,
    tilted: (t, p) => `The phone was propped at a tilt. The comparison lines shapes up by height and centre but not by rotation, so the whole outline is turned and overlaps ${p} better than ${t}.`,
    sloppy: (t, p) => `The limbs are far from the reference angles, and ${p} has a similar overall outline, so it edges ahead. This is the honest limit of comparing whole silhouettes instead of joint angles.`,
  };

  let worker = null, nextId = 1;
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
          return;
        }
        const p = pending.get(m.id);
        if (!p) return;
        pending.delete(m.id);
        if (m.type === 'result') p.resolve(m.result); else p.reject(new Error(m.message));
      };
    });
  }

  async function analyze(url, candidates) {
    const blob = await (await fetch(url)).blob();
    const bitmap = await createImageBitmap(blob);
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ type: 'analyze', id, bitmap, options: OPTIONS, reference: null, candidates }, [bitmap]);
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
      const names = manifest.names;
      const poses = Object.keys(names);

      // 1. Outline every reference, exactly as "Add all poses to my library" does.
      const candidates = [];
      for (const [i, pose] of poses.entries()) {
        status.textContent = `Outlining reference ${i + 1} of ${poses.length}…`;
        const r = await analyze(`samples/ballet-${pose}-reference.jpg`, []);
        if (r.ok) candidates.push({ id: pose, name: names[pose], points: r.points, aspect: r.metrics.aspect, solidity: r.metrics.solidity });
      }

      refCount = candidates.length;

      // 2. Recognise every test photo.
      const results = [];
      for (const [i, item] of manifest.images.entries()) {
        status.textContent = `Recognising test photo ${i + 1} of ${manifest.images.length}…`;
        const r = await analyze(`testset/${item.file}`, candidates);
        const top = r.ok && r.ranking.length ? r.ranking[0] : null;
        const own = r.ok ? r.ranking.find((x) => x.id === item.pose) : null;
        results.push({
          ...item,
          predicted: top ? top.id : 'none',
          topScore: top ? top.total : 0,
          ownScore: own ? own.total : 0,
          correct: !!top && top.id === item.pose,
          ms: r.ms || 0,
          canvas: r.ok ? thumb(r) : null,
        });
      }
      report(results, manifest, version);
      status.textContent = `Ran just now in your browser with OpenCV ${version}, on ${results.length} labelled photos.`;
    } catch (err) {
      status.textContent = 'The evaluation could not run: ' + err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run it again';
    }
  }

  function report(results, manifest, version) {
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

    const wrong = results.filter((r) => !r.correct);
    const confusions = wrong.map((r) => `<li><b>${esc(names[r.pose])}</b> (${esc(r.condition)}${levels[r.level] ? `, ${esc(levels[r.level].name)}` : ''}) → read as <b>${esc(names[r.predicted] || 'no shape found')}</b>: ${r.topScore}% vs ${r.ownScore}% for the right pose</li>`).join('');

    $('eval-results').innerHTML = `
      <div class="eval-score">
        <div><b>${pct(right, n)}</b><span>accuracy over ${refCount} poses</span></div>
        <div><b>${right} / ${n}</b><span>photos recognised correctly</span></div>
        <div><b>${Math.round(avgMs)} ms</b><span>per photo, on this device</span></div>
      </div>
      ${levelRows ? `<h3>By level of training</h3>
      <table class="eval-table" id="eval-by-level"><thead><tr><th>Level</th><th>What is in it</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>${levelRows}</tbody></table>` : ''}
      <h3>By condition</h3>
      <table class="eval-table" id="eval-by-condition"><thead><tr><th>Condition</th><th>What is different</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>${rows}</tbody></table>
      <h3>Every mistake</h3>
      ${wrong.length ? `<ul class="eval-list">${confusions}</ul>` : '<p>No mistakes on this run.</p>'}
      <h3>All ${n} test photos</h3>
      <div class="eval-grid"></div>`;
    const grid = $('eval-results').querySelector('.eval-grid');
    for (const r of results) {
      const fig = document.createElement('figure');
      fig.className = r.correct ? 'ok' : 'bad';
      if (r.canvas) fig.appendChild(r.canvas);
      fig.insertAdjacentHTML('beforeend', `<figcaption>${r.correct ? '✓' : '✗'} ${esc(names[r.pose])}<br><small>${esc(r.condition)} · read as ${esc(names[r.predicted] || 'none')}</small></figcaption>`);
      grid.appendChild(fig);
    }

    // Two failures, from different conditions where possible, each with its reason.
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
      img.src = `testset/${r.file}`;
      img.alt = `Test photo: ${names[r.pose]}, ${r.condition}`;
      div.appendChild(img);
      if (r.canvas) {                       // a copy: appendChild would move the canvas out of the grid above
        const copy = document.createElement('canvas');
        copy.width = r.canvas.width; copy.height = r.canvas.height;
        copy.getContext('2d').drawImage(r.canvas, 0, 0);
        div.appendChild(copy);
      }
      const why = (WHY[r.condition] || WHY.sloppy)(names[r.pose], names[r.predicted] || 'nothing');
      div.insertAdjacentHTML('beforeend', `<div><h3>Failure ${i + 1}: ${esc(names[r.pose])}, read as ${esc(names[r.predicted] || 'no shape')}</h3>
        <p class="muted">${esc(manifest.conditions[r.condition])} · scored ${r.topScore}% for the wrong pose, ${r.ownScore}% for the right one.</p>
        <p><b>Why:</b> ${esc(why)}</p></div>`);
      box.appendChild(div);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('eval-run').addEventListener('click', run);
    run();
  });
})();
