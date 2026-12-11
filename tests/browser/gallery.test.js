// Gallery test (2026-11-23), run like flow.test.js through cdp.mjs --print.
// Replaces only the worker call with the Python-OpenCV fixture, then checks that
// "Add all 24 poses" stores 24 named references, skips duplicates, and that opening
// an attempt auto-selects the matching reference.
(async () => {
  const fx = await (await fetch('tests/browser/fixtures/arabesque.json')).json();
  const out = [];
  const check = (name, ok) => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  const app = window.__ballet;
  await DB.resetAll();
  await app.renderLibrary();
  let calls = 0;
  app.vision.analyze = async () => {
    calls++;
    const r = structuredClone(fx.result);
    const bin = atob(r.pixels_b64); const px = new Uint8ClampedArray(bin.length);
    for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
    r.pixels = px; r.points = new Int32Array(r.points); delete r.pixels_b64; r.ranking = [];
    return r;
  };
  check('gallery lists 24 poses', document.querySelectorAll('#samples .pose').length === 24);
  check('48 sample buttons', document.querySelectorAll('#samples .sample').length === 48);
  check('8 poses per level', app.LEVELS.every((l) => document.querySelectorAll(`#level-${l.id} .pose`).length === 8));
  await app.addAllPoses();
  const refs = await DB.listReferences();
  check('24 references saved', refs.length === 24);
  check('names match the gallery', app.POSES.every((p) => refs.some((r) => r.name === p.name)));
  check('one worker call per pose', calls === 24);
  await app.addAllPoses();
  check('second click adds no duplicates', (await DB.listReferences()).length === 24 && calls === 24);
  check('reference select has 25 options', document.getElementById('ref-select').options.length === 25);
  document.getElementById('unlock-all').click();             // Grand jeté is Advanced: open it with the teacher switch
  document.querySelector('.sample[data-src="samples/ballet-grand-jete-attempt.jpg"]').click();
  await new Promise((r) => setTimeout(r, 300));
  const sel = document.getElementById('ref-select');
  check('attempt auto-selects its pose', sel.options[sel.selectedIndex].text === 'Grand jeté');
  document.getElementById('unlock-all').click();
  return out.join('\n');
})()
