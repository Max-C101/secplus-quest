// Scripted end-to-end checks for Sec+ Quest v2 (jsdom).
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'jsdom'));
const util = require('util');
const fs = require('fs');
const HTML = fs.readFileSync(process.argv[2], 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.log('  FAIL', msg); } else console.log('  ok  ', msg); };
const wait = ms => new Promise(r => setTimeout(r, ms));

function boot({ state, android, now } = {}) {
  const vc = new VirtualConsole(); const errs = [];
  vc.on('jsdomError', e => errs.push(String(e && e.message || e)));
  vc.on('error', e => errs.push(String(e)));
  const calls = [];
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://x.test/', virtualConsole: vc,
    beforeParse(w) {
      w.scrollTo = () => {}; w.TextEncoder = util.TextEncoder; w.TextDecoder = util.TextDecoder;
      w.HTMLElement.prototype.scrollIntoView = function () {};
      if (state) w.localStorage.setItem('secplus-quest-v1', JSON.stringify(state));
      if (android) w.AndroidBridge = {
        saveState: j => calls.push(['saveState', JSON.parse(j)]), haptic: k => calls.push(['haptic', k]),
        copyText: t => (calls.push(['copyText', t.length]), true), setReminder: (on, at) => calls.push(['setReminder', on, at]),
        notificationsAllowed: () => false, requestNotifications: () => calls.push(['requestNotifications'])
      };
    }
  });
  const w = dom.window, d = w.document;
  const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  const click = el => { if (!el) throw new Error('missing element'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  const act = (a, v) => click(v == null ? $(`[data-act="${a}"]`) : $(`[data-act="${a}"][data-v="${v}"]`));
  return { dom, w, d, $, $$, click, act, errs, calls, api: w.__spq };
}

// Answer whatever the current session item is (correctly unless wrong=true)
function answerCurrent(t, wrong) {
  const s = t.api.session, it = s.items[s.i];
  if (it.kind === 'intro') { t.act('next'); return 'intro'; }
  if (it.kind === 'match') {
    for (let i = 0; i < it.pairs.length; i++) { t.act('tile', 'L' + i); t.act('tile', 'R' + i); }
    t.act('next'); return 'match';
  }
  if (it.kind === 'order') {
    const seq = it.items.map((_, i) => i); if (wrong) [seq[0], seq[1]] = [seq[1], seq[0]];
    seq.forEach(ix => t.act('opick', ix)); t.act('checkOrder'); t.act('next'); return 'order';
  }
  const k = wrong ? it.opts.findIndex(o => o !== it.ans) : it.opts.indexOf(it.ans);
  t.act('pick', k);
  if (it.blank) ok(t.$('.blank') && t.$('.blank').textContent.trim() === it.opts[k], 'fill-in-the-blank shows the chosen word');
  t.act('check'); t.act('next'); return it.blank ? 'blank' : it.tf ? 'tf' : 'mcq';
}
function playLesson(t, id, { wrongFirst = false } = {}) {
  t.act('lessonSheet', id); t.act('startLesson', id);
  const kinds = new Set(); let n = 0, wrongDone = !wrongFirst;
  while (t.api.view === 'session' && n++ < 60) {
    const it = t.api.session.items[t.api.session.i];
    const wrong = !wrongDone && (it.kind === 'mcq');
    if (wrong) wrongDone = true;
    kinds.add(answerCurrent(t, wrong));
  }
  return kinds;
}
function runChain(t) {
  const seen = []; let n = 0;
  while (t.api.view === 'chain' && n++ < 12) {
    const k = t.api.chain.scr[t.api.chain.i].k; seen.push(k);
    if (k === 'quests') t.$$('[data-act="claim"]').forEach(b => t.click(b));
    if (k === 'remind') { t.act('remindYes'); continue; }
    t.act('chainNext');
  }
  return seen;
}

(async () => {
  console.log('\n# 1. Fresh install: home, path, header');
  let t = boot();
  await wait(30);
  ok(t.$$('.node').length === 31, '31 lesson nodes on the path');
  ok(t.$$('.unit').length === 5, '5 units');
  ok(!!t.$('.bubble'), 'START bubble on current lesson');
  ok(/💎100/.test(t.$('.stats').textContent.replace(/\s/g, '')), 'starts with 100 gems');
  ok(t.$$('.nav button').length === 5, '5 nav tabs');
  ok(t.api.state.quests && t.api.state.quests.list.length === 3, '3 daily quests generated');
  ok(t.api.state.league && t.api.state.league.rivals.length === 29, 'league with 29 rivals');
  ok(t.$('.speech') && t.$('.speech').textContent.includes('Sentry'), 'mascot greeting for first-timers');

  console.log('\n# 2. Lesson level 0 (intro + mcq/tf/blank + match), perfect, then chain');
  t.act('go', 'profile'); t.act('goal', '10'); // easy goal so the streak screen appears
  t.act('go', 'learn');
  let kinds = playLesson(t, 'gc1');
  ok(kinds.has('intro') && kinds.has('match') && (kinds.has('mcq') || kinds.has('tf')), 'saw intro, match and multiple choice: ' + [...kinds].join(','));
  ok(t.api.view === 'chain', 'lesson ends in celebration chain');
  ok(/Perfect lesson|Lesson complete/.test(t.$('.result h1').textContent), 'result screen: ' + t.$('.result h1').textContent);
  ok(t.$('.breakdown').textContent.includes('Perfect lesson +5'), 'XP breakdown shows perfect bonus');
  let chainSeen = runChain(t);
  ok(chainSeen.includes('streak'), 'streak screen shown when daily goal hit: ' + chainSeen.join(' → '));
  ok(chainSeen.includes('quests'), 'quest progress screen shown');
  ok(chainSeen.includes('league'), 'league screen shown first time');
  ok(chainSeen.includes('ach'), 'badge unlocked screen (Sharpshooter)');
  let S = t.api.state;
  ok(S.lessons.gc1.lvl === 1 && S.c.perfect === 1, 'lesson level 1, perfect counted');
  ok(curStreak(S) === 1, 'streak is 1');
  ok(S.league.xp === S.xp, 'league XP tracks earned XP (' + S.league.xp + ')');
  ok(S.gems > 100, 'gems earned (' + S.gems + ')');

  console.log('\n# 3. Level-up replay includes put-in-order; wrong answer costs a heart and is re-asked');
  playLesson(t, 'gc2'); runChain(t); // level 0 of gc2
  kinds = playLesson(t, 'gc2', { wrongFirst: true });
  ok(kinds.has('order'), 'order exercise appears at lesson level 1+: ' + [...kinds].join(','));
  ok(t.api.state.hearts === 4, 'one heart lost for the wrong answer (hearts=' + t.api.state.hearts + ')');
  ok(t.api.chain && /Lesson complete/.test(t.$('.result h1').textContent), 'non-perfect lesson result');
  runChain(t);
  ok(t.api.state.lessons.gc2.lvl === 2, 'gc2 now level 2');
  ok(t.$$('.lvl').length >= 2, 'level badges on path nodes');

  console.log('\n# 4. Fill-in-the-blank renders');
  let sawBlank = false, guard = 0;
  for (let round = 0; round < 5 && !sawBlank; round++) {
    t.act('lessonSheet', 'gc3'); t.act('startLesson', 'gc3'); guard = 0;
    while (t.api.view === 'session' && guard++ < 60) { const k = answerCurrent(t); if (k === 'blank') sawBlank = true; }
    runChain(t);
  }
  ok(sawBlank, 'fill-in-the-blank question answered and rendered the chosen word');

  console.log('\n# 5. Practice tab: review, speed round, exam');
  t.act('go', 'practice');
  ok(t.$$('.mode').length === 3, 'three practice modes');
  t.act('startReview'); guard = 0;
  while (t.api.view === 'session' && guard++ < 40) answerCurrent(t);
  ok(/Practice complete/.test(t.$('.result h1').textContent), 'review completes');
  runChain(t);
  t.act('go', 'practice'); t.act('startSpeed');
  ok(t.api.session.mode === 'speed' && !!t.$('#sbar'), 'speed round started with timer bar');
  for (let i = 0; i < 4; i++) { const it = t.api.session.cur; t.act('spick', it.opts.indexOf(it.ans)); await wait(300); }
  ok(t.api.session.ok === 4, 'speed round scored 4');
  t.api.session.deadline = Date.now() - 1; await wait(250);
  ok(t.api.view === 'chain' && /New best|Time/.test(t.$('.result h1').textContent), 'speed round ends at time up: ' + (t.$('.result h1') || {}).textContent);
  runChain(t);
  ok(t.api.state.c.speedBest === 4, 'speed best saved');
  t.act('go', 'practice'); t.act('examInfo'); t.act('startExam');
  ok(t.api.session.items.length === 30, 'exam has 30 questions');
  const perUnit = {}; t.api.session.items.forEach(i => perUnit[i.u.n] = (perUnit[i.u.n] || 0) + 1);
  ok(JSON.stringify(perUnit) === JSON.stringify({ 1: 5, 2: 7, 3: 6, 4: 8, 5: 4 }), 'exam weighted 5/7/6/8/4 by domain');
  guard = 0;
  while (t.api.view === 'session' && guard++ < 40) { const s = t.api.session, it = s.items[s.i]; t.act('pick', guard % 4 === 0 ? it.opts.findIndex(o => o !== it.ans) : it.opts.indexOf(it.ans)); t.act('examNext'); }
  ok(t.api.view === 'chain' && t.$$('.missed .card').length > 0, 'exam result lists misses (' + t.$$('.missed .card').length + ')');
  runChain(t);

  console.log('\n# 6. Tabs render: league, quests/shop, profile');
  t.act('go', 'league'); ok(t.$$('.lrow').length === 30 && !!t.$('.zone.up'), 'league table with 30 rows and promotion zone');
  t.act('go', 'quests'); ok(t.$$('.shopitem').length >= 3, 'shop items listed');
  const g0 = t.api.state.gems; t.click(t.$('[data-act="buy"][data-v="boost"]'));
  ok(t.api.state.gems === g0 - 80 && t.api.state.boostUntil > Date.now(), 'bought Double XP boost');
  ok(!!t.$('.stat.boost'), 'boost timer in header');
  t.act('go', 'profile');
  ok(t.$$('.ach').length === 11 && !!t.$('.cal'), 'badges grid and streak calendar');
  ok(!t.$('[data-act="remindToggle"]'), 'reminder settings hidden on web');

  console.log('\n# 7. Backup → reset → restore round trip');
  const xpBefore = t.api.state.xp;
  t.act('backup'); await wait(50);
  const code = t.$('#bk').value; ok(/^SPQ1[GJ]:/.test(code), 'backup code produced (' + code.length + ' chars)');
  t.act('close'); t.act('resetAsk'); t.act('resetYes'); ok(t.api.state.xp === 0, 'reset cleared XP');
  t.act('go', 'profile'); t.act('restore'); t.$('#rs').value = code; t.act('restoreGo'); await wait(80);
  ok(t.api.state.xp === xpBefore, 'restore brought XP back (' + t.api.state.xp + ')');
  ok(t.errs.length === 0, 'no script errors: ' + t.errs.slice(0, 3).join(' | '));

  console.log('\n# 8. Migration from v1 (SY0-701) data');
  const today = new Date(), dk = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const yday = new Date(today); yday.setDate(yday.getDate() - 1);
  const v1 = { v: 1, xp: 345, streak: 6, longest: 9, lastGoalDay: dk(yday), days: { [dk(yday)]: 40 }, hearts: 3, heartsAt: Date.now(),
    lessons: { gc1: { done: 2, best: 100 }, gc3: { done: 1, best: 80 }, sa2: { done: 3, best: 90 }, so5: { done: 1, best: 70 } },
    srs: { 'gc1.0': { b: 2, d: 0, s: 2, c: 2 } }, exams: [{ at: Date.now(), ok: 20, n: 30, pct: 67 }], settings: { goal: 30, examDate: '2027-03-15', sound: true }, updatedAt: 5 };
  t = boot({ state: v1 }); await wait(30); S = t.api.state;
  ok(S.cv === 2 && S.xp === 345 && S.streak === 6 && S.longest === 9, 'XP and streak kept');
  ok(S.lessons.gc1.lvl === 2 && S.lessons.gc4.done === 1 && S.lessons.so2.lvl === 3 && S.lessons.so8.lvl === 1, 'old lessons mapped to new ids (gc3→gc4, sa2→so2, so5→so8)');
  ok(Object.keys(S.srs).length === 0, 'review deck restarted');
  ok(S.gems === 100 && S.freezes === 1, 'welcome gift: 100 gems + 1 freeze');
  ok(S.settings.examDate === '2027-03-15' && S.exams.length === 1, 'settings and exam history kept');
  ok(t.$('.sheet') && /v2 is here/.test(t.$('.sheet').textContent), 'what\'s-new sheet shown once');
  ok(curStreak(S) === 6, 'streak still alive');

  console.log('\n# 9. Streak freeze saves a missed day; without freezes the streak breaks and can be repaired');
  const d3 = new Date(today); d3.setDate(d3.getDate() - 3);
  const base = JSON.parse(JSON.stringify(t.api.state)); base.migratedFrom = null;
  t = boot({ state: Object.assign({}, base, { streak: 12, lastGoalDay: dk(d3), freezes: 2, gems: 500 }) }); await wait(30); S = t.api.state;
  ok(S.freezes === 0 && curStreak(S) === 12 && Object.keys(S.frozen).length === 2, 'two freezes used, 12-day streak kept');
  ok(!!t.$('.banner.ice'), 'freeze banner on home');
  t = boot({ state: Object.assign({}, base, { streak: 12, lastGoalDay: dk(d3), freezes: 1, gems: 500, frozen: {} }) }); await wait(30); S = t.api.state;
  ok(S.streak === 0 && S.lostStreak && S.lostStreak.n === 12, 'streak broken when freezes run out');
  ok(!!t.$('[data-act="repair"]'), 'repair offer shown');
  t.act('repair'); S = t.api.state;
  ok(curStreak(S) === 12 && S.gems === 350, 'repaired for 150 gems');

  console.log('\n# 10. League rollover promotes a top finisher');
  const lw = new Date(today); lw.setDate(lw.getDate() - 7 - ((today.getDay() + 6) % 7));
  const st10 = Object.assign({}, base, { league: { week: dk(lw), tier: 0, xp: 5000, rivals: base.league.rivals } });
  t = boot({ state: st10 }); await wait(30); S = t.api.state;
  ok(S.league.tier === 1 && S.league.week !== dk(lw), 'promoted to Silver for a new week');
  ok(t.$('.sheet') && /Promoted to Silver/.test(t.$('.sheet').textContent), 'promotion sheet shown');
  ok(S.c.maxTier === 1, 'max tier recorded');

  console.log('\n# 11. Android bridge: widget summary, reminders prompt, haptics');
  t = boot({ android: true }); await wait(30);
  const lastSave = () => t.calls.filter(c => c[0] === 'saveState').pop();
  ok(!!lastSave(), 'pushes summary to native on start');
  const sum = lastSave()[1];
  ok(['streak', 'todayXP', 'goal', 'dues', 'gems', 'leagueRank', 'leagueTier', 'questsDone'].every(k => k in sum), 'summary has widget fields');
  ok(t.calls.some(c => c[0] === 'setReminder'), 'syncs reminder settings to native');
  playLesson(t, 'gc1'); const seenA = runChain(t);
  ok(seenA.includes('remind'), 'asks to turn on reminders after first lesson');
  ok(t.calls.some(c => c[0] === 'requestNotifications') && t.calls.some(c => c[0] === 'setReminder' && c[1] === true), 'requests notification permission + schedules');
  ok(t.calls.some(c => c[0] === 'haptic'), 'haptics routed to native');
  t.act('go', 'profile'); ok(!!t.$('[data-act="remindToggle"]') && !!t.$('#remindAt') && !!t.$('[data-act="askNotif"]'), 'reminder settings + allow-notifications button on Android');
  ok(t.w.__back() === true && t.api.view === 'learn', 'back button returns to Learn tab');
  ok(t.w.__back() === false, 'back on Learn exits the app');
  ok(t.errs.length === 0, 'no script errors: ' + t.errs.slice(0, 3).join(' | '));

  console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL CHECKS PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(2); });

function curStreak(S) {
  const d = new Date(), dk = x => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  const y = new Date(d); y.setDate(y.getDate() - 1);
  return (S.lastGoalDay === dk(d) || S.lastGoalDay === dk(y)) ? S.streak : 0;
}
