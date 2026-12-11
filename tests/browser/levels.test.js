// Levels-of-training test (2026-12-10), run like flow.test.js through cdp.mjs --print, phase 1 of 2.
// Replaces only the worker call with the Python-OpenCV fixture (score overridden per attempt), then checks
// locking, the pass verdict, unlocking from saved attempts, and the teacher switch. Leaves its data in the
// profile for levels-reload.test.js, which checks that progress survives a browser restart.
(async () => {
  const fx = await (await fetch('tests/browser/fixtures/arabesque.json')).json();
  const out = [];
  const check = (name, ok) => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (id) => document.getElementById(id);
  const app = window.__ballet;
  const btn = (slug, kind = 'attempt') => document.querySelector(`.sample[data-src="samples/ballet-${slug}-${kind}.jpg"]`);
  await DB.resetAll();
  app.state.settings.unlockAll = false; app.state.settings.level = 'beginner'; app.state.settings.autosave = true;
  await app.renderLibrary();
  check('no schema change: DB_VERSION is still 1', DB.DB_VERSION === 1);
  check('3 level tabs, Beginner selected', $('level-tabs').querySelectorAll('[role=tab]').length === 3
    && $('tab-level-beginner').getAttribute('aria-selected') === 'true');
  check('Beginner open, Intermediate and Advanced locked', !btn('tendu-derriere').disabled && btn('retire').disabled && btn('grand-jete').disabled);
  check('locked level is shown greyed with what is needed', document.querySelector('#level-intermediate').classList.contains('locked')
    && /Pass 5 of the 8 Beginner poses at 65% or more to unlock: 0 of 5 so far/.test($('level-intermediate').textContent)
    && /Unlock Intermediate first/.test($('level-advanced').textContent));

  // Every Beginner pose in the library (as "Add all poses" would name them).
  const blob = await (await fetch('samples/ballet-first-bras-bas-reference.jpg')).blob();
  const beg = app.POSES.filter((p) => p.level === 'beginner');
  for (const p of beg) await DB.saveReference({ id: 'ref-' + p.slug, name: p.name, createdAt: Date.now(), points: new Int32Array(fx.reference.points),
    aspect: fx.reference.aspect, solidity: fx.reference.solidity, imageBlob: blob, thumbBlob: blob });
  // Four passes already in the history (an existing user's saved attempts).
  for (const p of beg.slice(0, 4)) await DB.saveAttempt({ id: 'a-' + p.slug, createdAt: Date.now(), refId: 'ref-' + p.slug, refName: p.name,
    score: 66, parts: { shape: 60, proportions: 80, openness: 80 }, metrics: fx.result.metrics, ms: 1, originalBlob: blob, resultBlob: blob, thumbBlob: blob });
  await app.renderLibrary();
  check('progress derived from saved attempts: 4/8', /4\/8/.test($('tab-level-beginner').textContent) && /4 of 5 so far/.test($('level-intermediate').textContent));
  check('still locked at 4 of 5', btn('retire').disabled);

  let nextScore = 60;
  app.vision.analyze = async () => {
    const r = structuredClone(fx.result);
    const bin = atob(r.pixels_b64); const px = new Uint8ClampedArray(bin.length);
    for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
    r.pixels = px; r.points = new Int32Array(r.points); delete r.pixels_b64;
    r.score.total = nextScore; r.score.parts = { shape: nextScore, proportions: 90, openness: 90 }; r.ranking = [];
    return r;
  };
  const attempt = async (slug, score) => {
    nextScore = score;
    const n = (await DB.listAttempts()).length;
    btn(slug).click();
    for (let i = 0; i < 100 && (await DB.listAttempts()).length === n; i++) await sleep(50);
    await sleep(150);
  };
  await app.addAllPoses();                                   // its "Added … poses" banner hides itself after 5 s
  check('Add all adds the other 16 poses', (await DB.listReferences()).length === 24);
  await attempt('tendu-derriere', 60);
  check('a 60% Beginner attempt is "Not passed yet", 5 points to go', /^Not passed yet · Beginner needs 65%, 5 points to go/.test($('level-verdict').textContent));
  check('a fail does not unlock', btn('retire').disabled);
  await attempt('tendu-derriere', 65);
  check('a 65% Beginner attempt is "Passed"', /^Passed · Beginner pass mark 65%/.test($('level-verdict').textContent));
  check('5 of 8 passed unlocks Intermediate', !btn('retire').disabled && !document.querySelector('#level-intermediate').classList.contains('locked'));
  check('unlock banner shown', !$('banner').hidden && /Intermediate unlocked!/.test($('banner').textContent));
  await sleep(5500);
  check('the older "Added" banner timer does not hide the unlock banner', !$('banner').hidden && /Intermediate unlocked!/.test($('banner').textContent));
  check('Advanced still locked, needs Intermediate passes', btn('grand-jete').disabled && /0 of 5 so far/.test($('level-advanced').textContent));
  check('passed pose shows a check and best score', /✓ 66%/.test(document.querySelector('.pose[data-slug="first-bras-bas"]').textContent));

  // Regression (2026-12-10 review): re-rendering after a save must not move focus or the page under the pointer.
  btn('tendu-devant').focus();
  const y = btn('tendu-devant').getBoundingClientRect().top;
  await app.renderLibrary();
  check('focus stays on the same button after a re-render', document.activeElement === btn('tendu-devant'));
  check('button does not move after a re-render', Math.abs(btn('tendu-devant').getBoundingClientRect().top - y) < 1);

  // Teacher / preview switch: opens everything without touching progress.
  $('unlock-all').click();
  check('Unlock all levels opens Advanced', !btn('grand-jete').disabled && /teacher preview/.test($('level-advanced').textContent));
  $('unlock-all').click();
  check('switching it off locks Advanced again', btn('grand-jete').disabled);
  $('tab-level-intermediate').click();
  check('level tab switches the visible level', !$('level-intermediate').hidden && $('level-beginner').hidden);
  await sleep(600);                                          // let the debounced settings save finish
  return out.join('\n');
})()
