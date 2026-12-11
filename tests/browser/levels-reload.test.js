// Levels-of-training test, phase 2 of 2: run in a NEW Chrome process with the same --profile as
// levels.test.js. Checks that progress and the chosen level survive a browser restart, then cleans up.
(async () => {
  const out = [];
  const check = (name, ok) => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  const $ = (id) => document.getElementById(id);
  const btn = (slug) => document.querySelector(`.sample[data-src="samples/ballet-${slug}-attempt.jpg"]`);
  for (let i = 0; i < 50 && !window.__ballet.state.progressLoaded; i++) await new Promise((r) => setTimeout(r, 100));
  check('progress survives a restart: Beginner 5/8', /5\/8/.test($('tab-level-beginner').textContent));
  check('Intermediate still unlocked after restart', !btn('retire').disabled);
  check('Advanced still locked after restart', btn('grand-jete').disabled);
  check('selected level remembered (Intermediate)', $('tab-level-intermediate').getAttribute('aria-selected') === 'true' && !$('level-intermediate').hidden);
  check('teacher switch remembered as off', !$('unlock-all').checked);
  await DB.resetAll();
  return out.join('\n');
})()
