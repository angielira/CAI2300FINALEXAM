// Main-thread flow test, run inside the app page by cdp.mjs (--print).
// Replaces only the worker call with the Python-OpenCV fixture, then drives the real UI:
// select a reference, open a sample, and check drawing, score, coach text and auto-save.
(async () => {
  const fx = await (await fetch('tests/browser/fixtures/arabesque.json')).json();
  const out = [];
  const check = (name, ok) => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  await DB.resetAll();
  const refBlob = await (await fetch('samples/ballet-arabesque-reference.jpg')).blob();
  await DB.saveReference({ id: 'ref-arabesque', name: 'Arabesque', createdAt: Date.now(), points: new Int32Array(fx.reference.points),
    aspect: fx.reference.aspect, solidity: fx.reference.solidity, imageBlob: refBlob, thumbBlob: refBlob });
  const app = window.__ballet;
  app.state.settings.refId = 'ref-arabesque';
  await app.renderLibrary();
  check('reference appears in the select', document.getElementById('ref-select').value === 'ref-arabesque');
  let sentReference = null;
  let sentCandidates = null;
  let sentOptions = null;
  app.vision.analyze = async (bitmap, options, reference, candidates) => {
    sentReference = reference; sentCandidates = candidates; sentOptions = options;
    const r = structuredClone(fx.result);
    const bin = atob(r.pixels_b64); const px = new Uint8ClampedArray(bin.length);
    for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
    r.pixels = px; r.points = new Int32Array(r.points); delete r.pixels_b64;
    r.score.parts = { shape: r.score.parts.shape, proportions: 96, openness: 97 };
    r.ranking = [{ id: 'ref-arabesque', name: 'Arabesque', total: r.score.total }, { id: 'x', name: 'Penché', total: 38 }];
    return r;
  };
  // Arabesque is an Intermediate pose: locked for a new user, so its buttons are disabled until the teacher switch is on.
  check('locked level disables its buttons', document.querySelector('.sample[data-src="samples/ballet-arabesque-attempt.jpg"]').disabled);
  document.getElementById('unlock-all').click();
  check('teacher switch enables them', !document.querySelector('.sample[data-src="samples/ballet-arabesque-attempt.jpg"]').disabled);
  document.querySelector('.sample[data-src="samples/ballet-arabesque-attempt.jpg"]').click();
  for (let i = 0; i < 80 && document.getElementById('score-row').hidden; i++) await new Promise((r) => setTimeout(r, 100));
  for (let i = 0; i < 80 && !document.querySelector('#tab-history .hrow'); i++) await new Promise((r) => setTimeout(r, 100));
  check('reference contour was sent to the worker', sentReference && sentReference.points.length === fx.reference.points.length);
  check('score shown', document.getElementById('score').textContent === String(fx.result.score.total));
  check('coach text shown', document.getElementById('coach').textContent.length > 20);
  check('canvas sized to result', document.getElementById('canvas').width === fx.result.width);
  check('metrics shown', document.querySelectorAll('#metrics div').length === 7);
  check('metrics name the path (drawn sample: brightness)', /Found by\s*Brightness · drawn sample/.test(document.getElementById('metrics').textContent));
  check('a drawn sample is sent with drawnSample: true', sentOptions && sentOptions.drawnSample === true);
  check('attempt auto-saved to IndexedDB', (await DB.listAttempts()).length === 1);
  check('history row rendered', !!document.querySelector('#tab-history .hrow'));
  check('library poses sent for recognition', sentCandidates && sentCandidates.length === 1 && sentCandidates[0].name === 'Arabesque');
  check('recognised pose shown', /Looks most like: Arabesque/.test(document.getElementById('ranking').textContent));
  check('gallery shows 24 poses', document.querySelectorAll('#samples .pose').length === 24);
  check('verdict uses the Intermediate pass mark', new RegExp(`^${fx.result.score.total >= 70 ? 'Passed' : 'Not passed yet'} · Intermediate`).test(document.getElementById('level-verdict').textContent));
  check('perf line mentions 0 Mats', /Mats still in memory: 0/.test(document.getElementById('perf').textContent));
  document.getElementById('unlock-all').click();            // leave the teacher switch off again
  window.scrollTo(0, 0);
  return out.join('\n') + '\nscore=' + document.getElementById('score').textContent + ' coach="' + document.getElementById('coach').textContent + '"';
})()
