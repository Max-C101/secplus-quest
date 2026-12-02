/* ============================================================
   Sec+ Quest v2 — app logic
   ============================================================ */

/* ---------- index ---------- */
const LESSONS = [], ALLQ = {}, ORDS = {};
UNITS.forEach((u, ui) => { u.n = ui + 1; u.lessons.forEach((l, li) => { l.u = u; l.li = li; LESSONS.push(l);
  l.qids = l.qs.map((x, i) => { const id = l.id + "." + i; ALLQ[id] = { id, q: x[0], opts: x[1], e: x[2], l, u }; return id; });
  l.oids = (l.ord || []).map((o, i) => { const id = l.id + ".o" + i; ORDS[id] = Object.assign({ id, l, u }, o); return id; });
}); });
const BYID = Object.fromEntries(LESSONS.map(l => [l.id, l]));
const TOTALQ = Object.keys(ALLQ).length;
const EXAM_PER = [5, 7, 6, 8, 4]; // 30 questions, weighted like SY0-801 (16/24/19/27/14)

/* ---------- utils ---------- */
const DAY = 864e5, REGEN = 2 * 36e5, MAXH = 5, IV = [0, 1, 3, 7, 16, 35], MAXFREEZE = 2;
const app = document.getElementById("app");
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pad = n => String(n).padStart(2, "0");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKey = (d = new Date()) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parseKey = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dayKey(d); };
const diffDays = (a, b) => Math.round((parseKey(b) - parseKey(a)) / DAY);
const weekKey = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return dayKey(x); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function hashStr(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const sshuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function fmtDur(ms) { ms = Math.max(0, ms); const m = Math.floor(ms / 6e4), s = Math.floor(ms % 6e4 / 1e3); return m + ":" + pad(s); }
function fmtHM(ms) { ms = Math.max(0, ms); const d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / 36e5), m = Math.ceil(ms % 36e5 / 6e4); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; }
const uvars = u => `--uc:${u.c};--ud:${u.d};--uc2:${u.t}`;
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

/* ---------- state ---------- */
const LS_KEY = "secplus-quest-v1";
const OLD_MAP = { gc1: "gc1", gc2: "gc2", gc3: "gc4", gc4: "gc5", tv1: "tv1", tv2: "tv3", tv3: "tv4", tv4: "tv5", tv5: "tv6", sa1: "sa1", sa2: "so2", sa3: "sa3", sa4: "sa5", so1: "so1", so2: "so6", so3: "so5", so4: "so4", so5: "so8", pm1: "pm1", pm2: "pm2", pm3: "pm3" };
function defState() {
  return { v: 2, cv: CONTENT_VERSION, xp: 0, gems: 100, streak: 0, longest: 0, lastGoalDay: "", days: {}, gdays: {}, frozen: {}, freezes: 1, lostStreak: null,
    hearts: MAXH, heartsAt: Date.now(), lessons: {}, srs: {}, exams: [], quests: null, league: null, leagueResult: null, seenLeague: false, ach: {},
    c: { perfect: 0, lessons: 0, speedBest: 0, speedRuns: 0, quests: 0, chests: 0, reviews: 0, examBest: 0, night: 0, early: 0, promos: 0, maxTier: 0, legend: 0 },
    boostUntil: 0, remindAsked: false, banners: [], migratedFrom: null,
    settings: { goal: 30, examDate: "", sound: true, haptics: true, remind: true, remindAt: "19:00" }, updatedAt: 0 };
}
function normalize(o) {
  const d = defState(); if (!o || typeof o !== "object") return d;
  const s = Object.assign(d, o);
  s.settings = Object.assign(defState().settings, o.settings || {});
  s.c = Object.assign(defState().c, o.c || {});
  ["days", "gdays", "frozen", "lessons", "srs", "ach"].forEach(k => { if (!s[k] || typeof s[k] !== "object" || Array.isArray(s[k])) s[k] = {}; });
  ["exams", "banners"].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  ["xp", "gems", "streak", "longest", "freezes", "hearts", "heartsAt", "boostUntil"].forEach(k => { if (typeof s[k] !== "number" || !isFinite(s[k])) s[k] = d[k]; });
  if (!o.cv || o.cv < CONTENT_VERSION) migrate(s, o);
  return s;
}
function migrate(s, o) {
  const old = o.lessons || {}, nl = {};
  Object.keys(old).forEach(k => { const nk = OLD_MAP[k], r = old[k]; if (!nk || !r) return; const done = r.done || 0; nl[nk] = { lvl: Math.min(5, done), done, best: r.best || 0 }; });
  s.lessons = nl; s.srs = {}; s.cv = CONTENT_VERSION; s.v = 2;
  if (typeof o.gems !== "number") s.gems = 100;
  if (typeof o.freezes !== "number") s.freezes = 1;
  s.c.lessons = Object.values(nl).reduce((a, r) => a + r.done, 0);
  const g = (o.settings && o.settings.goal) || 30;
  Object.keys(s.days).forEach(k => { if (s.days[k] >= g) s.gdays[k] = 1; });
  if (o.v === 1 || Object.keys(old).length || (o.xp || 0) > 0) s.migratedFrom = "SY0-701";
}
let S = defState();
try { const raw = localStorage.getItem(LS_KEY); if (raw) S = normalize(JSON.parse(raw)); } catch (e) { }
function lsSet() { try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { } }

/* ---------- native bridge (Android app) ---------- */
const NB = window.AndroidBridge || null;
function nb(fn, ...a) { try { if (NB && typeof NB[fn] === "function") return NB[fn](...a); } catch (e) { } return undefined; }

/* ---------- cloud sync (web version only) ---------- */
const cloud = { ref: null, status: "local", writing: false, pending: false, timer: null, retried: false };
function save() { S.updatedAt = Date.now(); lsSet(); pushNative(); if (cloud.ref) { clearTimeout(cloud.timer); cloud.timer = setTimeout(pushCloud, 1200); } }
async function pushCloud() {
  if (!cloud.ref) return;
  if (cloud.writing) { cloud.pending = true; return; }
  cloud.writing = true;
  try { await cloud.ref.set({ v: 2, updatedAt: S.updatedAt, state: JSON.parse(JSON.stringify(S)) }); cloud.status = "synced"; cloud.retried = false; }
  catch (e) { const c = e && e.code;
    if ((c === "unavailable" || c === "resource_exhausted") && !cloud.retried) { cloud.retried = true; cloud.pending = true; await sleep(2000 + Math.random() * 2000); }
    else { cloud.ref = null; cloud.status = "local"; } }
  cloud.writing = false; refreshSync();
  if (cloud.pending && cloud.ref) { cloud.pending = false; pushCloud(); }
}
async function initCloud() {
  if (NB || !(window.claude && typeof window.claude.use === "function")) return;
  try {
    const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
    if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    const ref = db.collection("data/users/" + id).doc("progress");
    cloud.status = "connecting"; refreshSync();
    const snap = await ref.get();
    cloud.ref = ref; cloud.status = "synced";
    const rs = snap.exists ? (snap.data() || {}).state : null;
    if (rs && (rs.updatedAt || 0) > (S.updatedAt || 0)) {
      S = normalize(JSON.parse(JSON.stringify(rs))); lsSet(); ensureDay(); regen();
      if (view !== "session" && view !== "chain") render();
    } else if (S.updatedAt && (!rs || S.updatedAt > (rs.updatedAt || 0))) pushCloud();
    refreshSync();
  } catch (e) { cloud.ref = null; cloud.status = "local"; refreshSync(); }
}
function refreshSync() { const el = document.getElementById("sync"); if (el) el.outerHTML = syncHTML(); }
function syncHTML() {
  if (NB) return `<div id="sync" class="sync ok"><i></i>Progress saved on this phone. Use Backup to keep a copy.</div>`;
  const ok = cloud.status === "synced";
  return `<div id="sync" class="sync ${ok ? "ok" : ""}"><i></i>${ok ? "Progress synced to your Claude account" : cloud.status === "connecting" ? "Connecting…" : "Progress saved in this browser"}</div>`;
}

/* ---------- sound + haptics ---------- */
let actx = null;
const SFX = {
  tap: [[880, .035, .05]], good: [[660, .12, .12], [990, .12, .16]], bad: [[220, .08, .16], [165, .08, .22]],
  pair: [[740, .09, .09], [988, .09, .12]], done: [[523, .12, .15], [659, .12, .15], [784, .12, .15], [1047, .13, .32]],
  chest: [[392, .1, .09], [523, .1, .09], [659, .11, .1], [1047, .13, .34]], level: [[523, .11, .13], [784, .11, .13], [1047, .12, .13], [1568, .11, .36]],
  streak: [[330, .11, .13], [440, .11, .13], [660, .13, .34]], buy: [[880, .09, .08], [1320, .09, .14]], tick: [[1200, .03, .03]]
};
function sfx(kind, combo) {
  if (!S.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
    const mult = kind === "good" && combo >= 3 ? 1 + Math.min(combo, 12) * 0.035 : 1;
    (SFX[kind] || SFX.tap).forEach(([f, g, d], i) => {
      const o = actx.createOscillator(), gn = actx.createGain();
      o.type = kind === "bad" ? "triangle" : "sine"; o.frequency.value = f * mult;
      const t = actx.currentTime + i * 0.085;
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(g, t + 0.012); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(gn); gn.connect(actx.destination); o.start(t); o.stop(t + d + 0.05);
    });
  } catch (e) { }
}
function buzz(kind) {
  if (!S.settings.haptics) return;
  if (NB) { nb("haptic", kind || "light"); return; }
  try { navigator.vibrate && navigator.vibrate(kind === "error" ? [30, 40, 30] : kind === "success" ? [15, 40, 25] : 10); } catch (e) { }
}

/* ---------- art ---------- */
function mascot(mood, size, cls) {
  mood = mood || "happy"; size = size || 72;
  const ink = "#1f2d3d";
  const eyes = mood === "cheer"
    ? `<path d="M30 67 Q38 58 46 67" stroke="${ink}" stroke-width="4.5" fill="none" stroke-linecap="round"/><path d="M54 67 Q62 58 70 67" stroke="${ink}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`
    : `<ellipse cx="38" cy="66" rx="9" ry="10" fill="#fff"/><ellipse cx="62" cy="66" rx="9" ry="10" fill="#fff"/>` +
      (mood === "sad" ? `<circle cx="38" cy="69" r="4.6" fill="${ink}"/><circle cx="62" cy="69" r="4.6" fill="${ink}"/>` : `<circle cx="40" cy="67" r="4.6" fill="${ink}"/><circle cx="64" cy="67" r="4.6" fill="${ink}"/><circle cx="41.6" cy="65" r="1.6" fill="#fff"/><circle cx="65.6" cy="65" r="1.6" fill="#fff"/>`);
  const brows = mood === "sad" ? `<path d="M29 55 L45 59" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/><path d="M71 55 L55 59" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>` : "";
  const mouth = { happy: `<path d="M41 82 Q50 90 59 82" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    sad: `<path d="M42 89 Q50 81 58 89" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    cheer: `<path d="M39 79 Q50 98 61 79 Z" fill="${ink}"/><path d="M44 88 Q50 93 56 88 Z" fill="#ff7b8a"/>`,
    wow: `<ellipse cx="50" cy="85" rx="6" ry="7.5" fill="${ink}"/>` }[mood] || "";
  const blush = mood === "sad" ? "" : `<ellipse cx="25" cy="79" rx="5.5" ry="3.2" fill="#ff9aa8" opacity=".75"/><ellipse cx="75" cy="79" rx="5.5" ry="3.2" fill="#ff9aa8" opacity=".75"/>`;
  return `<svg class="mascot ${cls || ""}" width="${size}" height="${Math.round(size * 1.1)}" viewBox="0 0 100 110" aria-hidden="true">
    <path d="M31 50 V35 a19 19 0 0 1 38 0 V50" fill="none" stroke="#a7b4be" stroke-width="10" stroke-linecap="round"/>
    <rect x="12" y="46" width="76" height="60" rx="20" fill="#58a700"/><rect x="12" y="46" width="76" height="54" rx="20" fill="#58cc02"/>
    <rect x="19" y="50" width="15" height="5" rx="2.5" fill="#9ae84f" opacity=".8"/>${eyes}${brows}${mouth}${blush}</svg>`;
}
const IC = {
  star: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="#afafaf"><path d="M7 10V7.5a5 5 0 0110 0V10h.5A1.5 1.5 0 0119 11.5v8a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 19.5v-8A1.5 1.5 0 016.5 10zm2.5 0h5V7.5a2.5 2.5 0 00-5 0z"/></svg>',
  crown: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-2 10H5z"/></svg>'
};
function tierBadge(t, size) {
  const T = TIERS[t]; size = size || 64;
  return `<svg width="${size}" height="${Math.round(size * 1.12)}" viewBox="0 0 64 72" aria-hidden="true"><path d="M32 3 L59 13 V35 C59 52 47 63 32 69 C17 63 5 52 5 35 V13 Z" fill="${T.c}" stroke="rgba(0,0,0,.18)" stroke-width="3"/>
    <path d="M32 10 L52 17.5 V35 C52 48 43 56.5 32 61" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="3" stroke-linecap="round"/>
    <path d="M32 22l3.6 7.4 8.1 1.2-5.9 5.7 1.4 8.1-7.2-3.8-7.2 3.8 1.4-8.1-5.9-5.7 8.1-1.2z" fill="#fff"/></svg>`;
}
function confetti() {
  const cs = ["#58cc02", "#1cb0f6", "#ffc800", "#ff4b8b", "#ce82ff", "#ff9600"]; let h = "";
  for (let i = 0; i < 38; i++) h += `<span class="confetti" style="left:${Math.random() * 100}%;background:${cs[i % 6]};animation-duration:${1.6 + Math.random() * 1.6}s;animation-delay:${Math.random() * .5}s"></span>`;
  return h;
}
function avatarColor(name) { const p = ["#58cc02", "#1cb0f6", "#ff9600", "#ce82ff", "#ff4b8b", "#2ec27e", "#ffc800", "#7a5cff", "#00b5a3", "#ff6f3c"]; return p[hashStr(name) % p.length]; }

/* ---------- hearts, xp, levels, streak ---------- */
function regen() {
  if (S.hearts >= MAXH) { S.hearts = MAXH; return false; }
  const n = Math.floor((Date.now() - S.heartsAt) / REGEN);
  if (n > 0) { S.hearts = Math.min(MAXH, S.hearts + n); S.heartsAt += n * REGEN; return true; }
  return false;
}
function loseHeart() { if (S.hearts >= MAXH) S.heartsAt = Date.now(); S.hearts = Math.max(0, S.hearts - 1); }
function nextHeartIn() { return REGEN - (Date.now() - S.heartsAt); }
const xpForLevel = L => 25 * (L - 1) * L;
function levelFor(xp) { let L = 1; while (xp >= xpForLevel(L + 1)) L++; return L; }
function curStreak() { const t = dayKey(); return (S.lastGoalDay === t || S.lastGoalDay === addDays(t, -1)) ? S.streak : 0; }
function streakAtRisk() { const t = dayKey(); return S.streak > 0 && S.lastGoalDay === addDays(t, -1) && (S.days[t] || 0) < S.settings.goal; }
const boostOn = () => S.boostUntil > Date.now();
const STREAK_GEMS = { 3: 10, 7: 25, 14: 40, 30: 75, 50: 100, 100: 200, 150: 200, 200: 250, 365: 500 };

function checkStreak() {
  const t = dayKey(), y = addDays(t, -1);
  if (!S.lastGoalDay || S.streak === 0 || S.lastGoalDay === t || S.lastGoalDay === y) return false;
  const missed = diffDays(S.lastGoalDay, t) - 1;
  if (missed <= 0) return false;
  if (S.freezes >= missed) {
    S.freezes -= missed;
    for (let i = 1; i <= missed; i++) S.frozen[addDays(S.lastGoalDay, i)] = 1;
    S.lastGoalDay = y;
    addBanner({ k: "freeze", n: missed });
  } else {
    S.lostStreak = { n: S.streak, day: t };
    S.streak = 0;
  }
  return true;
}
function repairPrice() { return 150; }
function canRepair() { return !!(S.lostStreak && S.lostStreak.day === dayKey() && S.lostStreak.n >= 2 && curStreak() === 0); }
function addBanner(b) { b.id = Date.now() + Math.random(); S.banners = (S.banners || []).filter(x => x.k !== b.k).concat([b]).slice(-3); }

function addXP(n) {
  ensureDay();
  const t = dayKey();
  S.xp += n; S.days[t] = (S.days[t] || 0) + n;
  const ks = Object.keys(S.days).sort(); while (ks.length > 120) delete S.days[ks.shift()];
  if (S.league) S.league.xp += n;
  questBump("xp", n);
  let goalHit = false, milestone = null;
  if (S.days[t] >= S.settings.goal && S.lastGoalDay !== t) {
    S.streak = S.lastGoalDay === addDays(t, -1) ? S.streak + 1 : 1;
    S.lastGoalDay = t; S.gdays[t] = 1; S.longest = Math.max(S.longest, S.streak); goalHit = true;
    if (S.lostStreak && S.streak === 1 && S.lostStreak.day !== t) S.lostStreak = null;
    if (STREAK_GEMS[S.streak]) { milestone = { n: S.streak, gems: STREAK_GEMS[S.streak] }; S.gems += milestone.gems; }
  }
  return { goalHit, milestone };
}

/* ---------- spaced repetition ---------- */
function grade(id, ok) {
  if (!ALLQ[id]) return;
  const r = S.srs[id] || { b: 0, d: 0, s: 0, c: 0 };
  r.s++; if (ok) { r.c++; r.b = Math.min(5, r.b + 1); } else r.b = 0;
  r.d = Date.now() + (ok ? IV[r.b] * DAY : 10 * 6e4); S.srs[id] = r;
}
const box = id => (S.srs[id] && S.srs[id].b) || 0;
const mastery = ids => ids.length ? ids.reduce((a, id) => a + Math.min(box(id), 4) / 4, 0) / ids.length : 0;
const unitQids = u => u.lessons.flatMap(l => l.qids);
function readiness() { return UNITS.reduce((a, u) => a + u.w * mastery(unitQids(u)), 0) / 100; }
const seenCount = () => Object.keys(S.srs).filter(id => ALLQ[id]).length;
const lvlOf = l => (S.lessons[l.id] && S.lessons[l.id].lvl) || 0;
const legendCount = () => LESSONS.filter(l => lvlOf(l) >= 5).length;
const isDone = l => lvlOf(l) >= 1;
const isUnlocked = l => l.li === 0 || isDone(l.u.lessons[l.li - 1]);
function currentLesson() { return LESSONS.find(l => isUnlocked(l) && !isDone(l)) || null; }
function dueIds() { const now = Date.now(); return Object.keys(S.srs).filter(id => ALLQ[id] && S.srs[id].d <= now).sort((a, b) => S.srs[a].d - S.srs[b].d); }
function daysToExam() { if (!S.settings.examDate) return null; const t = parseKey(S.settings.examDate), n = new Date(); n.setHours(0, 0, 0, 0); return Math.round((t - n) / DAY); }

/* ---------- daily quests ---------- */
const QT = {
  xp: { ic: "⚡", t: n => `Earn ${n} XP` },
  lessons: { ic: "📘", t: n => `Complete ${plural(n, "lesson")}`, ns: [1, 2, 3] },
  perfect: { ic: "🌟", t: n => n === 1 ? "Finish a lesson with no mistakes" : `Get ${n} perfect lessons`, ns: [1, 1, 2] },
  combo: { ic: "🔥", t: n => `Get ${n} correct in a row`, ns: [5, 7, 10] },
  review: { ic: "🧠", t: n => `Answer ${n} practice questions`, ns: [10, 15, 20] },
  speed: { ic: "⏱️", t: n => `Score ${n}+ in a Speed Round`, ns: [6, 8, 11] },
  accuracy: { ic: "🎯", t: () => "Finish a lesson with 90%+ accuracy", ns: [1, 1, 1] }
};
function ensureQuests() {
  const t = dayKey(); if (S.quests && S.quests.day === t) return false;
  const r = rng(hashStr("quests:" + t));
  const g = S.settings.goal, xpN = g >= 50 ? 80 : g >= 30 ? 50 : g >= 20 ? 40 : 25;
  const picks = sshuffle(["lessons", "perfect", "combo", "review", "speed", "accuracy"], r).slice(0, 2);
  const list = [{ k: "xp", n: xpN, p: 0, done: false, claimed: false, g: 15 }];
  picks.forEach(k => { const lv = Math.floor(r() * 3); list.push({ k, n: QT[k].ns[lv], p: 0, done: false, claimed: false, g: [10, 15, 20][lv] }); });
  S.quests = { day: t, list, bonus: false };
  return true;
}
function questBump(k, v, mode) {
  ensureQuests();
  S.quests.list.forEach(q => { if (q.k !== k || q.done) return; q.p = mode === "max" ? Math.max(q.p, v) : q.p + v; if (q.p >= q.n) { q.p = q.n; q.done = true; S.c.quests++; } });
}
function claimQuest(i) {
  const q = S.quests && S.quests.list[i]; if (!q || !q.done || q.claimed) return 0;
  q.claimed = true; S.gems += q.g; S.c.chests++;
  return q.g;
}
function claimBonus() {
  if (!S.quests || S.quests.bonus || !S.quests.list.every(q => q.claimed)) return null;
  S.quests.bonus = true;
  if (S.freezes < MAXFREEZE) { S.freezes++; return "🧊 +1 Streak Freeze"; }
  S.gems += 30; return "💎 +30 gems";
}
const questsDone = () => S.quests ? S.quests.list.filter(q => q.done).length : 0;
const unclaimed = () => S.quests ? S.quests.list.filter(q => q.done && !q.claimed).length : 0;

/* ---------- leagues ---------- */
const TIERS = [{ n: "Bronze", c: "#cd7f32" }, { n: "Silver", c: "#a8b3bd" }, { n: "Gold", c: "#ffc800" }, { n: "Sapphire", c: "#1cb0f6" }, { n: "Ruby", c: "#ff4b6e" },
  { n: "Emerald", c: "#2ec27e" }, { n: "Amethyst", c: "#a560e8" }, { n: "Pearl", c: "#f2a8c8" }, { n: "Obsidian", c: "#4b4b5a" }, { n: "Diamond", c: "#5fd4f5" }];
const PROMO = 7, DEMO = 5, NRIV = 29;
const RIVALS = ["packet_pete", "rootkit_rita", "cipher_sam", "nmap_nina", "firewall_fred", "hashbrown", "zero_day_zoe", "sudo_sara", "bitlocker_ben", "phish_finder",
  "salt_n_hash", "vpn_vic", "token_tara", "honeypot_hal", "captcha_kat", "port_scan_pat", "acl_ali", "ssh_shay", "kerberos_kai", "tls_tom", "sandbox_sid",
  "logwatch_liv", "patch_tuesday", "mfa_maya", "aes_andy", "rsa_rosa", "blue_team_bo", "red_team_rae", "purple_pam", "soc_sophie", "siem_simon", "cve_cara",
  "edr_eddie", "xdr_xena", "waf_walt", "dmz_dee", "zero_trust_zack", "ids_ivy", "pki_piper", "ocsp_oli", "nac_nate", "dlp_dana", "sso_sky", "oauth_otto",
  "hsm_hank", "tpm_tess", "risk_rex", "bia_bianca", "rpo_ray", "canary_cam", "gpo_gus", "selinux_sel", "syslog_syd", "netflow_nell", "ipfix_iggy"];
function makeLeague(week, tier) {
  const r = rng(hashStr("league:" + week + ":" + tier)), mean = 70 * Math.pow(1.32, tier);
  const names = sshuffle(RIVALS.slice(), r).slice(0, NRIV);
  const rivals = names.map(n => {
    const idle = r() < 0.12, f = 0.2 + Math.pow(r(), 1.6) * 2.6, W = idle ? 0 : Math.round(mean * f);
    const w = []; for (let i = 0; i < 7; i++) w.push(r() < 0.22 ? 0 : 0.3 + r());
    const sum = w.reduce((a, b) => a + b, 0) || 1;
    return { n, d: w.map(x => Math.round(W * x / sum)), h: 7 + Math.floor(r() * 6) };
  });
  return { week, tier, xp: 0, rivals };
}
function rivalXP(rv, week, now) {
  now = now || new Date(); const start = parseKey(week); let tot = 0;
  for (let i = 0; i < 7; i++) {
    const ds = new Date(start); ds.setDate(start.getDate() + i);
    const de = new Date(ds); de.setDate(ds.getDate() + 1);
    if (now >= de) tot += rv.d[i];
    else if (now > ds) { const hr = (now - ds) / 36e5; tot += Math.round(rv.d[i] * clamp((hr - rv.h) / (23 - rv.h), 0, 1)); }
  }
  return tot;
}
function standings(now) {
  const L = S.league; if (!L) return [];
  const rows = L.rivals.map(r => ({ n: r.n, xp: rivalXP(r, L.week, now), me: false }));
  rows.push({ n: "You", xp: L.xp, me: true });
  return rows.sort((a, b) => b.xp - a.xp || (a.me ? -1 : b.me ? 1 : 0));
}
function myRank(now) { const st = standings(now); return st.findIndex(r => r.me) + 1; }
function weekEnds() { const s = parseKey(weekKey()); s.setDate(s.getDate() + 7); return s; }
function ensureLeague() {
  const wk = weekKey();
  if (!S.league) { S.league = makeLeague(wk, 0); return true; }
  if (S.league.week === wk) return false;
  const old = S.league, end = parseKey(old.week); end.setDate(end.getDate() + 7);
  const rank = myRank(end); let tier = old.tier, res = "stay", gems = 0;
  if (rank <= PROMO && tier < TIERS.length - 1) { tier++; res = "up"; gems = 20 + (rank <= 3 ? 20 : 0); S.c.promos++; }
  else if (rank > NRIV + 1 - DEMO && tier > 0) { tier--; res = "down"; }
  else if (rank <= 3) gems = 20;
  S.gems += gems; S.c.maxTier = Math.max(S.c.maxTier, tier);
  S.leagueResult = { rank, from: old.tier, to: tier, res, gems, xp: old.xp };
  S.league = makeLeague(wk, tier);
  return true;
}
function ensureDay() { const a = checkStreak(), b = ensureQuests(), c = ensureLeague(); return a || b || c; }

/* ---------- achievements ---------- */
const ACH = [
  { id: "wildfire", n: "Wildfire", ic: "🔥", d: t => `Reach a ${t}-day streak`, tiers: [3, 7, 14, 30, 60, 100], v: () => S.longest },
  { id: "sage", n: "Sage", ic: "⚡", d: t => `Earn ${t} XP`, tiers: [100, 500, 1000, 2500, 5000, 10000], v: () => S.xp },
  { id: "sharp", n: "Sharpshooter", ic: "🎯", d: t => `Finish ${plural(t, "perfect lesson")}`, tiers: [1, 5, 10, 25, 50, 100], v: () => S.c.perfect },
  { id: "scholar", n: "Scholar", ic: "📚", d: t => `Learn ${t} questions`, tiers: [25, 50, 100, 200, 300], v: () => seenCount() },
  { id: "legend", n: "Legendary", ic: "👑", d: t => `Get ${plural(t, "lesson")} to Legendary`, tiers: [1, 3, 5, 10, 20, LESSONS.length], v: () => legendCount() },
  { id: "speed", n: "Speed Demon", ic: "⏱️", d: t => `Score ${t} in a Speed Round`, tiers: [5, 10, 15, 20, 25], v: () => S.c.speedBest },
  { id: "champ", n: "Champion", ic: "🏆", d: t => `Reach the ${TIERS[t].n} League`, tiers: [1, 3, 5, 7, 9], v: () => S.c.maxTier },
  { id: "exam", n: "Exam Ready", ic: "📝", d: t => `Score ${t}% on a practice exam`, tiers: [70, 80, 85, 90, 95], v: () => S.c.examBest },
  { id: "quest", n: "Quester", ic: "🎁", d: t => `Complete ${t} daily quests`, tiers: [3, 10, 30, 75, 150], v: () => S.c.quests },
  { id: "owl", n: "Night Owl", ic: "🦉", d: () => "Finish a lesson after 10 PM", tiers: [1], v: () => S.c.night },
  { id: "bird", n: "Early Bird", ic: "🐦", d: () => "Finish a lesson before 7 AM", tiers: [1], v: () => S.c.early }
];
function checkAch() {
  const out = [];
  ACH.forEach(a => { const v = a.v(); let lv = S.ach[a.id] || 0;
    while (lv < a.tiers.length && v >= a.tiers[lv]) { lv++; const g = 5 * lv; S.gems += g; out.push({ a, lv, g }); }
    S.ach[a.id] = lv; });
  return out;
}

/* ---------- shop ---------- */
const SHOP = [
  { id: "freeze", n: "Streak Freeze", ic: "🧊", d: "Protects your streak for one missed day. Hold up to 2.", p: 100, can: () => S.freezes < MAXFREEZE, why: "You already have 2", buy: () => { S.freezes++; } },
  { id: "hearts", n: "Refill Hearts", ic: "❤️", d: "Back to 5 hearts right now.", p: 60, can: () => S.hearts < MAXH, why: "Hearts are full", buy: () => { S.hearts = MAXH; S.heartsAt = Date.now(); } },
  { id: "boost", n: "Double XP · 15 min", ic: "⚡", d: "Earn 2× XP on everything for 15 minutes.", p: 80, can: () => !boostOn(), why: "Already active", buy: () => { S.boostUntil = Date.now() + 15 * 6e4; } }
];
function buy(id) {
  const it = SHOP.find(x => x.id === id); if (!it) return;
  if (!it.can()) { toast(it.why); return; }
  if (S.gems < it.p) { toast(`You need ${it.p - S.gems} more gems`); buzz("error"); return; }
  S.gems -= it.p; it.buy(); save(); sfx("buy"); buzz("success"); toast(`${it.ic} ${it.n}!`);
  closeSheet(); render();
}
function repairStreak() {
  if (!canRepair()) return;
  const p = repairPrice(); if (S.gems < p) { toast(`You need ${p - S.gems} more gems`); return; }
  S.gems -= p; S.streak = S.lostStreak.n; S.lastGoalDay = addDays(dayKey(), -1); S.lostStreak = null;
  save(); sfx("streak"); buzz("success"); toast(`🔥 ${S.streak}-day streak restored!`); closeSheet(); render();
}

/* ---------- native summary (widget + reminders) ---------- */
function pushNative() {
  if (!NB) return;
  try {
    const t = dayKey(), rank = S.league ? myRank() : 0;
    nb("saveState", JSON.stringify({ streak: S.streak, lastGoalDay: S.lastGoalDay, todayKey: t, todayXP: S.days[t] || 0, goal: S.settings.goal,
      dues: Object.keys(S.srs).filter(id => ALLQ[id]).map(id => S.srs[id].d), hearts: S.hearts, heartsAt: S.heartsAt, xp: S.xp, gems: S.gems,
      examDate: S.settings.examDate, lessonsDone: LESSONS.filter(isDone).length, lessons: LESSONS.length,
      leagueRank: rank, leagueTier: S.league ? TIERS[S.league.tier].n : "", questsDone: questsDone(), questsTotal: S.quests ? S.quests.list.length : 3, freezes: S.freezes }));
  } catch (e) { }
}

/* ---------- toast ---------- */
function toast(msg) { const el = document.createElement("div"); el.className = "toast"; el.textContent = msg; document.body.appendChild(el); setTimeout(() => el.remove(), 2500); }

/* ============================================================
   VIEWS
   ============================================================ */
let view = "learn", sess = null, overlay = null, chain = null;

function header() {
  const st = curStreak(), risk = streakAtRisk();
  return `<header class="top"><div class="chip">${mascot("happy", 26)} Sec+ <small>${EXAM_CODE}</small></div>
  <div class="stats">${boostOn() ? `<button class="stat boost" data-act="shop">⚡2× <span id="boostT">${fmtDur(S.boostUntil - Date.now())}</span></button>` : ""}
  <button class="stat ${st ? "fire" : "dim"}" data-act="streakInfo" aria-label="Streak"><span class="em">${risk ? "⏳" : "🔥"}</span>${st}</button>
  <button class="stat gem" data-act="shop" aria-label="Gems"><span class="em">💎</span>${S.gems}</button>
  <button class="stat heart" data-act="hearts" aria-label="Hearts"><span class="em">❤️</span>${S.hearts}</button></div></header>`;
}
function nav() {
  const due = dueIds().length, uq = unclaimed();
  const t = [["learn", "🏠", "Learn", 0], ["practice", "🧠", "Practice", due], ["league", "🏆", "League", 0], ["quests", "🎁", "Quests", uq], ["profile", "👤", "Profile", 0]];
  return `<nav class="nav"><div class="nav-in">${t.map(([k, i, l, b]) => `<button class="${view === k ? "on" : ""}" data-act="go" data-v="${k}"><span class="ico">${i}</span>${l}${b ? `<span class="dot">${b > 9 ? "9+" : b}</span>` : ""}</button>`).join("")}</div></nav>`;
}

function greeting() {
  const h = new Date().getHours(), st = curStreak(), today = S.days[dayKey()] || 0, due = dueIds().length;
  if (canRepair()) return ["sad", `Oh no, your ${S.lostStreak.n}-day streak ended! You can repair it today.`];
  if (streakAtRisk()) return h >= 18 ? ["sad", `Your 🔥 ${S.streak}-day streak ends at midnight! One lesson saves it.`] : ["happy", `Keep your 🔥 ${S.streak}-day streak alive today!`];
  if (today >= S.settings.goal) return ["cheer", `Daily goal done! Extra XP pushes you up the ${S.league ? TIERS[S.league.tier].n : ""} League. 🏆`];
  if (due > 0) return ["happy", `${plural(due, "review card")} ${due === 1 ? "is" : "are"} due. Quick practice?`];
  if (!S.c.lessons) return ["cheer", "Hi, I'm Sentry! Let's get you Security+ certified. Tap START below."];
  return ["happy", (h < 12 ? "Good morning!" : h < 18 ? "Good afternoon!" : "Good evening!") + " Ready for a quick lesson?"];
}
function bannersHTML() {
  let h = "";
  if (boostOn()) h += `<div class="banner gold"><span class="e">⚡</span><span class="grow">Double XP is on! Everything earns 2× for the next <b>${fmtHM(S.boostUntil - Date.now())}</b>.</span></div>`;
  if (canRepair()) h += `<div class="banner fire"><span class="e">💔</span><span class="grow">Your ${S.lostStreak.n}-day streak ended. Repair it today for 💎 ${repairPrice()}.</span><button class="btn orange sm" data-act="repair">Repair</button></div>`;
  (S.banners || []).forEach(b => {
    if (b.k === "freeze") h += `<div class="banner ice"><span class="e">🧊</span><span class="grow">A Streak Freeze saved your streak${b.n > 1 ? ` for ${b.n} days` : ""}! ${S.freezes} left.</span><button class="link" data-act="dismiss" data-v="${b.id}">OK</button></div>`;
  });
  return h;
}
function learnView() {
  const today = S.days[dayKey()] || 0, g = S.settings.goal, dte = daysToExam(), cur = currentLesson(), [mood, msg] = greeting(), due = dueIds().length;
  let h = `<div class="hello">${mascot(mood, 64, "bob")}<div class="speech">${esc(msg)}</div></div>${bannersHTML()}
  <div class="card"><div class="row"><div><h3>Daily goal</h3><div class="muted">${Math.min(today, g)} / ${g} XP today</div></div><div style="font-size:34px">${today >= g ? "🏆" : "🎯"}</div></div>
    <div class="pbar"><i style="width:${Math.min(100, today / g * 100)}%"></i></div>
    <div class="row" style="margin-top:12px"><button class="link" data-act="go" data-v="quests">🎁 Quests ${questsDone()}/${S.quests ? S.quests.list.length : 3}${unclaimed() ? " · chest ready!" : ""}</button>
    <span class="tiny">${dte == null ? `<button class="link" data-act="go" data-v="profile">Set exam date</button>` : dte >= 0 ? `📅 ${dte} days to exam` : "Exam date passed"}</span></div></div>`;
  if (due) h += `<button class="btn blue" data-act="startReview" style="margin-bottom:8px">🧠 Review ${plural(due, "due card")} · earn ❤️</button>`;
  UNITS.forEach(u => {
    const done = u.lessons.filter(isDone).length, m = Math.round(mastery(unitQids(u)) * 100);
    h += `<div class="unit" style="${uvars(u)}"><div class="k">Unit ${u.n} · ${u.w}% of exam</div><div class="n">${esc(u.name)}</div><div class="w"><span>${done}/${u.lessons.length} lessons</span><span>${m}% mastered</span></div></div><div class="path">`;
    const offs = [0, -52, -78, -52, 0, 52, 78, 52], C = 2 * Math.PI * 44;
    u.lessons.forEach((l, i) => {
      const lvl = lvlOf(l), un = isUnlocked(l), st = lvl >= 5 ? "legend" : lvl >= 1 ? "done" : un ? "open" : "locked", isCur = cur === l;
      const ring = (lvl > 0 || un) ? `<svg class="lring" viewBox="0 0 96 96"><circle cx="48" cy="48" r="44" fill="none" stroke="#eee" stroke-width="6"/>${lvl ? `<circle cx="48" cy="48" r="44" fill="none" stroke="${lvl >= 5 ? "#8a4fff" : u.c}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - lvl / 5)}" transform="rotate(-90 48 48)"/>` : ""}</svg>` : "";
      h += `<div class="stop" style="transform:translateX(${offs[(i + (u.n % 2 ? 0 : 4)) % 8]}px);${uvars(u)}">${isCur ? `<div class="bubble">START</div>` : ""}
        <div class="nodewrap">${ring}<button class="node ${st} ${isCur ? "cur" : ""}" data-act="lessonSheet" data-v="${l.id}" aria-label="${esc(l.t)}">${st === "legend" ? IC.crown : st === "done" ? IC.check : st === "locked" ? IC.lock : IC.star}</button>
        ${lvl ? `<span class="lvl ${lvl >= 5 ? "max" : ""}">${lvl >= 5 ? "👑" : "Lv " + lvl}</span>` : ""}</div><div class="slabel">${esc(l.t)}</div></div>`;
    });
    h += `</div>`;
  });
  h += `<div class="card center" style="margin-top:26px">${mascot("cheer", 56)}<h3>🏁 Course goal</h3><div class="muted">Take every lesson to Legendary 👑, then score 85%+ on practice exams before you book ${EXAM_CODE}.</div></div>`;
  return h;
}
function practiceView() {
  const due = dueIds().length, seen = seenCount(), best = S.exams.length ? Math.max(...S.exams.map(x => x.pct)) : null;
  let h = `<div class="hello">${mascot("happy", 56)}<div class="speech">Practice never costs hearts, and every session earns one back. ❤️</div></div>
  <button class="mode" data-act="startReview"><span class="mi" style="background:#ddf4ff">🧠</span><span><div class="t">Review</div><div class="s">${due ? `${plural(due, "card")} due · spaced repetition` : seen ? "Practice your weakest questions" : "Finish a lesson to unlock"}</div></span></button>
  <button class="mode" data-act="startSpeed"><span class="mi" style="background:#fff1dc">⏱️</span><span><div class="t">Speed Round</div><div class="s">60 seconds, rapid fire · Best: ${S.c.speedBest}</div></span></button>
  <button class="mode" data-act="examInfo"><span class="mi" style="background:#e9fbd9">📝</span><span><div class="t">Practice Exam</div><div class="s">30 questions · 35 min${best != null ? ` · Best: ${best}%` : ""}</div></span></button>
  <h2 class="sec">Drill a domain</h2>`;
  UNITS.forEach(u => { const m = Math.round(mastery(unitQids(u)) * 100);
    h += `<button class="drow" data-act="startDomain" data-v="${u.n}" style="${uvars(u)}"><span class="sw"></span><span><div class="t">${u.n}. ${esc(u.name)}</div><div class="s">${u.w}% of exam · 10 questions</div></span><span class="pct">${m}%</span></button>`; });
  if (S.exams.length) {
    h += `<h2 class="sec">Exam history</h2>`;
    S.exams.slice().reverse().slice(0, 8).forEach(x => { const d = new Date(x.at);
      h += `<div class="card row" style="padding:12px 16px"><div><b>${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</b> <span class="muted">· ${x.ok}/${x.n}${x.code && x.code !== EXAM_CODE ? " · " + x.code : ""}</span></div>
      <div style="font-weight:900;font-size:20px;color:${x.pct >= 85 ? "var(--green-d)" : x.pct >= 70 ? "var(--gold-d)" : "var(--red-d)"}">${x.pct}%</div></div>`; });
  }
  return h;
}
function leagueView() {
  const L = S.league, T = TIERS[L.tier], st = standings(), me = st.findIndex(r => r.me) + 1, left = weekEnds() - new Date();
  const next = L.tier < TIERS.length - 1 ? TIERS[L.tier + 1].n : null;
  let h = `<div class="card center">${tierBadge(L.tier, 76)}<h3 style="font-size:24px;margin-top:6px">${T.n} League</h3>
    <div class="muted">${next ? `Top ${PROMO} advance to ${next}` : "Top of the ladder. Stay in the top 3!"} · ⏰ ${fmtHM(left)} left</div>
    <div class="ladder">${TIERS.map((t, i) => `<span class="${i === L.tier ? "on" : i < L.tier ? "past" : ""}" style="background:${t.c}" title="${t.n}"></span>`).join("")}</div>
    <div class="muted" style="margin-top:8px">You're <b>#${me}</b> with <b>${L.xp} XP</b> this week</div></div><div class="card" style="padding:8px">`;
  st.forEach((r, i) => {
    const rk = i + 1;
    if (rk === PROMO + 1 && next) h += `<div class="zone up">▲ PROMOTION ZONE ▲</div>`;
    if (rk === NRIV + 2 - DEMO && L.tier > 0) h += `<div class="zone down">▼ DEMOTION ZONE ▼</div>`;
    h += `<div class="lrow ${r.me ? "me" : ""}" ${r.me ? 'id="merow"' : ""}><span class="rk ${rk <= 3 ? "t" + rk : ""}">${rk}</span><span class="av" style="background:${r.me ? "var(--green)" : avatarColor(r.n)}">${r.me ? "★" : esc(r.n.slice(0, 2).toUpperCase())}</span><span class="nm">${esc(r.me ? "You" : r.n)}</span><span class="xp">${r.xp} XP</span></div>`;
  });
  h += `</div><div class="tiny center">Your rivals are simulated study bots that earn XP through the week, so finishing near the top takes steady daily work. A new league starts every Monday.</div>`;
  return h;
}
function questsView() {
  ensureQuests();
  const end = parseKey(addDays(dayKey(), 1)) - new Date();
  let h = `<div class="hello">${mascot(unclaimed() ? "cheer" : "happy", 56)}<div class="speech">${unclaimed() ? "You've got chests to open! 🎁" : "Finish all 3 quests for a bonus reward!"}</div></div>
  <div class="row"><h2 class="sec" style="margin:8px 0">Daily Quests</h2><span class="tiny">⏰ ${fmtHM(end)} left</span></div>`;
  S.quests.list.forEach((q, i) => h += questRow(q, i, q.p));
  const all = S.quests.list.every(q => q.claimed);
  h += `<div class="qrow" style="background:#fafafa"><span class="qi">🏅</span><span class="grow"><div class="qt">Complete all 3 quests</div><div class="tiny">${S.quests.bonus ? "Bonus collected!" : S.freezes < MAXFREEZE ? "Reward: 🧊 Streak Freeze" : "Reward: 💎 30 gems"}</div></span>
    ${S.quests.bonus ? `<span class="chest">✅</span>` : all ? `<button class="chest ready" data-act="bonus">🎁</button>` : `<span class="chest" style="opacity:.35">🎁</span>`}</div>`;
  h += `<h2 class="sec">Shop <span class="pill" style="background:#ddf4ff;color:var(--blue-d)">💎 ${S.gems}</span></h2>`;
  if (canRepair()) h += shopRow({ ic: "🩹", n: `Repair ${S.lostStreak.n}-day streak`, d: "Today only: bring your streak back.", p: repairPrice() }, "repair");
  SHOP.forEach(it => h += shopRow(it, "buy"));
  h += `<div class="tiny" style="margin-top:6px">Earn gems from quest chests, streak milestones, league promotions, level-ups, badges and perfect lessons.</div>`;
  return h;
}
function questRow(q, i, p, from) {
  const pct = Math.round(p / q.n * 100), f = from == null ? pct : Math.round(from / q.n * 100);
  const chest = q.claimed ? `<span class="gemreward">+${q.g} 💎</span>` : q.done ? `<button class="chest ready" data-act="claim" data-v="${i}" aria-label="Open chest">🎁</button>` : `<span class="chest" style="opacity:.35">🎁</span>`;
  return `<div class="qrow" id="q${i}"><span class="qi">${QT[q.k].ic}</span><span class="grow"><div class="qt">${esc(QT[q.k].t(q.n))}</div>
    <div class="pbar ${q.done ? "green" : ""}" style="height:16px;margin-top:6px"><i style="width:${f}%" ${from != null ? `data-to="${pct}%"` : ""}></i><span>${p} / ${q.n}</span></div></span>${chest}</div>`;
}
function shopRow(it, act) {
  const ok = act === "repair" || it.can(), afford = S.gems >= it.p;
  return `<div class="shopitem"><span class="si">${it.ic}</span><span class="grow"><div class="t">${esc(it.n)}</div><div class="tiny">${esc(it.d)}${act === "buy" && it.id === "freeze" ? ` · You have ${S.freezes}` : ""}</div></span>
    <button class="btn ${ok && afford ? "blue" : ""} sm" data-act="${act}" data-v="${it.id || ""}" ${ok ? "" : "disabled"}><span class="price" style="color:inherit">💎 ${it.p}</span></button></div>`;
}
function profileView() {
  const L = levelFor(S.xp), lo = xpForLevel(L), hi = xpForLevel(L + 1), r = readiness(), pct = Math.round(r * 100), C = 2 * Math.PI * 46;
  const ids = Object.keys(S.srs).filter(id => ALLQ[id]), tot = ids.reduce((a, id) => a + S.srs[id].s, 0), cor = ids.reduce((a, id) => a + S.srs[id].c, 0);
  const dte = daysToExam(), unmast = TOTALQ - Object.keys(ALLQ).filter(id => box(id) >= 4).length;
  let h = `<div class="card"><div class="row" style="justify-content:flex-start">${mascot("happy", 64)}<div style="flex:1"><h3 style="margin:0">Level ${L}</h3>
    <div class="tiny">${S.xp - lo} / ${hi - lo} XP to Level ${L + 1}</div><div class="pbar purple" style="height:12px;margin-top:6px"><i style="width:${(S.xp - lo) / (hi - lo) * 100}%"></i></div></div></div>
    <div class="grid2" style="margin-top:14px"><div class="mini"><div class="v">⚡ ${S.xp}</div><div class="l">total XP</div></div><div class="mini"><div class="v">🔥 ${S.longest}</div><div class="l">longest streak</div></div>
    <div class="mini"><div class="v">${S.league ? `<span style="color:${TIERS[S.league.tier].c}">◆</span> ${TIERS[S.league.tier].n}` : "—"}</div><div class="l">league</div></div><div class="mini"><div class="v">👑 ${legendCount()}</div><div class="l">legendary lessons</div></div></div></div>`;
  h += calendarCard();
  h += `<div class="card ring"><svg width="112" height="112" viewBox="0 0 112 112"><circle cx="56" cy="56" r="46" fill="none" stroke="#e5e5e5" stroke-width="12"/>
    <circle cx="56" cy="56" r="46" fill="none" stroke="${pct >= 85 ? "#58cc02" : pct >= 50 ? "#ffc800" : "#1cb0f6"}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - r)}" transform="rotate(-90 56 56)"/>
    <text x="56" y="63" text-anchor="middle" font-family="Nunito,system-ui" font-weight="900" font-size="24" fill="#3c3c3c">${pct}%</text></svg>
    <div><h3>Exam readiness</h3><div class="muted">Mastery weighted by each domain's share of ${EXAM_CODE}. A question is mastered after 4 spaced correct reviews in a row.</div></div></div>`;
  if (dte != null && dte > 0) h += `<div class="card"><h3>📅 ${dte} days to go</h3><div class="muted">To master all ${TOTALQ} questions in time, aim for about <b>${Math.max(1, Math.ceil(unmast / Math.max(1, dte - 7)))}</b> a day. That leaves the last week for practice exams.</div></div>`;
  h += `<div class="card"><h3>By domain</h3>`;
  UNITS.forEach(u => { const m = Math.round(mastery(unitQids(u)) * 100); h += `<div class="dom" style="${uvars(u)}"><div class="row"><span>${u.n}. ${esc(u.name)} <span class="tiny">${u.w}%</span></span><span style="color:${u.t}">${m}%</span></div><div class="pbar"><i style="width:${m}%"></i></div></div>`; });
  h += `</div><h2 class="sec">Badges</h2><div class="achs">`;
  ACH.forEach(a => { const lv = S.ach[a.id] || 0, max = lv >= a.tiers.length, nextT = a.tiers[Math.min(lv, a.tiers.length - 1)], v = a.v();
    h += `<div class="ach ${max ? "max" : lv ? "got" : ""}"><div class="ai">${a.ic}</div><div class="an">${esc(a.n)}</div><div class="at">${max ? "MAX" : `Level ${lv}/${a.tiers.length}`}</div>
      ${max ? "" : `<div class="pbar orange"><i style="width:${Math.min(100, v / nextT * 100)}%"></i></div><div class="at" style="margin-top:3px">${esc(a.d(nextT))}</div>`}</div>`; });
  h += `</div>`;
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; }), vals = days.map(d => S.days[dayKey(d)] || 0), mx = Math.max(S.settings.goal, ...vals);
  h += `<div class="card" style="margin-top:14px"><h3>This week</h3><div class="week">${days.map((d, i) => `<div><span class="${vals[i] >= S.settings.goal ? "hit" : ""}" style="height:${Math.max(6, vals[i] / mx * 72)}px"></span><em>${"SMTWTFS"[d.getDay()]}</em></div>`).join("")}</div>
    <div class="grid2" style="margin-top:12px"><div class="mini"><div class="v">${LESSONS.filter(isDone).length}/${LESSONS.length}</div><div class="l">lessons done</div></div><div class="mini"><div class="v">${tot ? Math.round(cor / tot * 100) : 0}%</div><div class="l">answer accuracy</div></div></div></div>`;
  h += settingsCard();
  h += `<div class="tiny center" style="margin:10px 0 20px">Sec+ Quest v2 · CompTIA Security+ ${EXAM_CODE} objectives · ${TOTALQ} questions</div>`;
  return h;
}
function calendarCard() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), first = new Date(y, m, 1), dim = new Date(y, m + 1, 0).getDate(), lead = (first.getDay() + 6) % 7, t = dayKey();
  let cells = "";
  for (let i = 0; i < lead; i++) cells += `<span class="blank">.</span>`;
  for (let d = 1; d <= dim; d++) { const k = dayKey(new Date(y, m, d)); cells += `<span class="${S.gdays[k] ? "on" : S.frozen[k] ? "ice" : ""} ${k === t ? "today" : ""}">${d}</span>`; }
  return `<div class="card"><div class="row"><h3>🔥 ${curStreak()}-day streak</h3><span class="pill">🧊 ${S.freezes} freeze${S.freezes === 1 ? "" : "s"}</span></div>
    <div class="tiny">${now.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</div>
    <div class="cal">${"MTWTFSS".split("").map(c => `<b>${c}</b>`).join("")}${cells}</div></div>`;
}
function settingsCard() {
  const goals = [[10, "Casual"], [20, "Regular"], [30, "Serious"], [50, "Intense"]];
  let h = `<div class="card"><h3>Settings</h3>
    <div style="margin-top:12px;font-weight:800">Exam date</div><input type="date" id="examDate" value="${esc(S.settings.examDate)}">
    <div style="margin-top:16px;font-weight:800">Daily goal</div><div class="seg">${goals.map(([g, n]) => `<button class="${S.settings.goal === g ? "on" : ""}" data-act="goal" data-v="${g}">${n}<small>${g} XP</small></button>`).join("")}</div>`;
  if (NB) {
    const allowed = nb("notificationsAllowed");
    h += `<div class="setrow"><span>🔔 Streak reminders</span><button class="toggle ${S.settings.remind ? "on" : ""}" data-act="remindToggle" aria-label="Reminders"></button></div>
    ${S.settings.remind ? `<input type="time" id="remindAt" value="${esc(S.settings.remindAt)}"><div class="tiny" style="margin-top:6px">Plus a last-chance alert at 9:30 PM if your streak is at risk.</div>
    ${allowed === false ? `<button class="btn ghost" data-act="askNotif" style="margin-top:10px">Allow notifications</button>` : ""}` : ""}`;
  }
  h += `<div class="setrow"><span>🔊 Sound effects</span><button class="toggle ${S.settings.sound ? "on" : ""}" data-act="sound" aria-label="Sound"></button></div>
    <div class="setrow"><span>📳 Vibration</span><button class="toggle ${S.settings.haptics ? "on" : ""}" data-act="haptics" aria-label="Vibration"></button></div>
    <div style="margin-top:16px">${syncHTML()}</div>
    <div class="grid2" style="margin-top:12px"><button class="btn ghost" data-act="backup">Backup</button><button class="btn ghost" data-act="restore">Restore</button></div>
    <button class="btn plain" data-act="resetAsk" style="margin-top:10px;color:var(--red-d)">Reset all progress</button></div>`;
  return h;
}

/* ---------- sheets ---------- */
function openSheet(html, style) { overlay = { html, style: style || "" }; drawOverlay(); }
function closeSheet() { overlay = null; drawOverlay(); }
function drawOverlay() {
  let el = document.getElementById("ov"); if (el) el.remove(); if (!overlay) return;
  el = document.createElement("div"); el.id = "ov"; el.className = "overlay"; el.innerHTML = `<div class="sheet" style="${overlay.style}">${overlay.html}</div>`;
  el.addEventListener("click", e => { if (e.target === el) closeSheet(); }); document.body.appendChild(el);
}
function lessonSheet(id) {
  const l = BYID[id], u = l.u, rec = S.lessons[id], un = isUnlocked(l), lvl = lvlOf(l);
  let h = `<div class="qlabel"><span class="dot"></span>Unit ${u.n} · Lesson ${l.li + 1} of ${u.lessons.length}</div><h2 style="margin-top:6px">${esc(l.t)}</h2>`;
  if (lvl) h += `<div class="row" style="margin-top:8px"><span class="tiny">${lvl >= 5 ? "👑 Legendary" : `Level ${lvl} of 5`}</span><span class="tiny">best ${rec.best}%</span></div><div class="pbar ${lvl >= 5 ? "purple" : ""}" style="height:10px;margin-top:4px"><i style="width:${lvl / 5 * 100}%"></i></div>`;
  h += `<ul>${l.intro.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
  if (!un) h += `<button class="btn" disabled>🔒 Finish "${esc(u.lessons[l.li - 1].t)}" first</button>`;
  else h += `<button class="btn" data-act="startLesson" data-v="${id}" style="background:${lvl >= 5 ? "#8a4fff" : u.c};box-shadow:0 4px 0 ${lvl >= 5 ? "#6a35d1" : u.d}">${lvl === 0 ? "Start +10 XP" : lvl >= 5 ? "Practice (Legendary) +10 XP" : `Level up to ${lvl + 1} +10 XP`}</button>`;
  openSheet(h, uvars(u));
}
function heartsSheet() {
  regen();
  openSheet(`<h2>❤️ ${S.hearts} / ${MAXH} hearts</h2><ul style="--uc:var(--red)"><li>You lose a heart for each wrong answer in a lesson.</li><li>One heart refills every 2 hours${S.hearts < MAXH ? ` (next in ${fmtHM(nextHeartIn())})` : ""}.</li><li>Practice never costs hearts, and each session earns one back.</li></ul>
  <button class="btn blue" data-act="startReview">Practice to earn a heart</button>${S.hearts < MAXH ? `<button class="btn ghost" data-act="buy" data-v="hearts">Refill for 💎 60</button>` : ""}<button class="btn plain" data-act="close">Close</button>`);
}
function noHeartsSheet() {
  openSheet(`<div class="center">${mascot("sad", 70)}<h2>Out of hearts</h2><div class="muted" style="margin:6px 0 18px">Next heart in ${fmtHM(nextHeartIn())}. Practice now to earn one back, or refill with gems.</div></div>
  <button class="btn blue" data-act="startReview">Practice to earn a heart</button><button class="btn ghost" data-act="buy" data-v="hearts">Refill for 💎 60 (you have ${S.gems})</button><button class="btn plain" data-act="close">Later</button>`);
}
function streakSheet() {
  const st = curStreak(), today = S.days[dayKey()] || 0;
  openSheet(`<div class="center"><div style="font-size:64px">${st ? "🔥" : "🧯"}</div><h2>${st}-day streak</h2>
    <div class="muted" style="margin:6px 0 12px">${today >= S.settings.goal ? "You extended your streak today!" : `Earn ${S.settings.goal - today} more XP today to ${st ? "keep" : "start"} it.`}</div></div>
    ${calendarCard()}<ul style="--uc:var(--orange)"><li>Hit your daily goal (${S.settings.goal} XP) to grow your streak.</li><li>🧊 Streak Freezes (you have ${S.freezes}) protect a missed day automatically.</li><li>Milestones at 3, 7, 14, 30, 50 and 100 days earn gems. Longest: ${S.longest}.</li></ul>
    ${canRepair() ? `<button class="btn orange" data-act="repair">Repair ${S.lostStreak.n}-day streak · 💎 ${repairPrice()}</button>` : ""}<button class="btn ghost" data-act="close">Got it</button>`);
}
function shopSheet() {
  let h = `<h2>💎 ${S.gems} gems</h2><div class="muted" style="margin-bottom:12px">Spend gems on power-ups. Earn more from quests, streaks, leagues and badges.</div>`;
  if (canRepair()) h += shopRow({ ic: "🩹", n: `Repair ${S.lostStreak.n}-day streak`, d: "Today only.", p: repairPrice() }, "repair");
  SHOP.forEach(it => h += shopRow(it, "buy"));
  openSheet(h + `<button class="btn plain" data-act="close">Close</button>`);
}
function examInfoSheet() {
  openSheet(`<div class="center">${mascot("wow", 64)}<h2>Practice Exam</h2></div><ul style="--uc:var(--green)"><li>30 questions in 35 minutes, weighted like ${EXAM_CODE}: ${UNITS.map((u, i) => `${EXAM_PER[i]} from ${u.name}`).join(", ")}.</li>
  <li>No answers until the end. Then you'll see your score by domain and an explanation for every miss.</li><li>The real exam: up to 90 questions in 90 minutes, including performance-based questions. Passing is 750 on a 100–900 scale. Aim for 85%+ here before you book.</li></ul>
  <button class="btn" data-act="startExam">Start exam</button><button class="btn plain" data-act="close">Not now</button>`);
}
function homeSheets() {
  if (overlay) return;
  if (S.migratedFrom) {
    openSheet(`<div class="center">${mascot("cheer", 76, "jump")}<h2>Sec+ Quest v2 is here!</h2><div class="muted">Updated for the new ${EXAM_CODE} exam</div></div>
    <ul style="--uc:var(--green)"><li>${TOTALQ} questions in ${LESSONS.length} lessons, including AI threats, threat vectors, change management and automation.</li>
    <li>🏆 Weekly leagues, 🎁 daily quests with chests, 💎 gems and a shop, 👑 lesson levels and badges.</li>
    <li>⏱️ Speed Round, put-in-order questions, and streak freezes. You have 1 freeze to start.</li>
    <li>Your XP, streak and finished lessons carried over. The review deck restarts with the new questions.</li></ul>
    <button class="btn" data-act="close">Let's go</button>`); S.migratedFrom = null; save(); return;
  }
  const R = S.leagueResult;
  if (R) {
    const up = R.res === "up", down = R.res === "down";
    openSheet(`<div class="center">${tierBadge(R.to, 80)}<h2>${up ? `Promoted to ${TIERS[R.to].n}!` : down ? `Moved down to ${TIERS[R.to].n}` : `You stayed in ${TIERS[R.to].n}`}</h2>
      <div class="muted" style="margin:6px 0 16px">Last week you finished <b>#${R.rank}</b> with ${R.xp} XP.${R.gems ? ` +${R.gems} 💎` : ""} ${down ? "A fresh week starts now. You've got this." : up ? "The competition just got tougher!" : ""}</div></div>
      <button class="btn" data-act="close">Continue</button>`);
    S.leagueResult = null; save();
    if (up || R.rank <= 3) { sfx("level"); buzz("success"); }
  }
}

/* ============================================================
   SESSIONS
   ============================================================ */
function mkQ(id) {
  const Q = ALLQ[id], tf = Q.opts.length === 2 && Q.opts.includes("True") && Q.opts.includes("False");
  return { kind: "mcq", id, q: Q.q.replace(/\s*True or False\?\s*$/, ""), opts: tf ? ["True", "False"] : shuffle(Q.opts.slice()), ans: Q.opts[0], e: Q.e, tf, blank: Q.q.includes("___"), u: Q.u };
}
function mkOrder(oid) { const O = ORDS[oid]; return { kind: "order", id: oid, q: O.q, items: O.items, e: O.e, bank: shuffle(O.items.map((_, i) => i)), picked: [], u: O.u }; }
function snapshot() {
  ensureQuests();
  return { lvl: levelFor(S.xp), rank: S.league ? myRank() : 0, qday: S.quests.day, q: S.quests.list.map(q => q.p), streak: curStreak() };
}
function newSess(mode, items, extra) {
  return Object.assign({ mode, items, i: 0, goal: items.length, cleared: 0, ok: 0, bad: 0, combo: 0, maxCombo: 0, t0: Date.now(), state: "answer", sel: null, answered: 0, answers: [], before: snapshot() }, extra || {});
}
function begin(s) { closeSheet(); sess = s; view = "session"; render(); window.scrollTo(0, 0); }
function pickQs(ids, n) { const r = {}; ids.forEach(id => r[id] = Math.random()); return ids.slice().sort((a, b) => box(a) - box(b) || r[a] - r[b]).slice(0, n); }

function startLesson(id) {
  ensureDay(); regen(); if (S.hearts <= 0) { noHeartsSheet(); return; }
  const l = BYID[id], lvl = lvlOf(l);
  const qs = shuffle(pickQs(l.qids, Math.min(l.qids.length, [7, 8, 9, 10, 10, 10][lvl]))).map(mkQ);
  const items = []; if (lvl === 0) items.push({ kind: "intro", l });
  const mid = Math.min(3, qs.length); items.push(...qs.slice(0, mid), { kind: "match", pairs: l.pairs, u: l.u });
  const rest = qs.slice(mid);
  if (l.oids.length && lvl >= 1) rest.splice(Math.min(3, rest.length), 0, mkOrder(l.oids[(lvl - 1) % l.oids.length]));
  items.push(...rest);
  begin(newSess("lesson", items, { l, lvl }));
}
function practiceIds(pool, n) {
  const now = Date.now(), due = pool.filter(id => S.srs[id] && S.srs[id].d <= now).sort((a, b) => S.srs[a].d - S.srs[b].d);
  const seen = shuffle(pool.filter(id => S.srs[id] && !due.includes(id))).sort((a, b) => box(a) - box(b));
  return [...due, ...seen, ...shuffle(pool.filter(id => !S.srs[id]))].slice(0, n);
}
function startReview() {
  ensureDay();
  let pool = Object.keys(S.srs).filter(id => ALLQ[id]);
  if (pool.length < 8) pool = [...new Set([...pool, ...LESSONS.filter(isUnlocked).flatMap(l => l.qids)])];
  begin(newSess("review", shuffle(practiceIds(pool, 10)).map(mkQ), { title: "Review" }));
}
function startDomain(n) { ensureDay(); const u = UNITS[n - 1]; begin(newSess("review", shuffle(practiceIds(unitQids(u), 10)).map(mkQ), { title: u.name })); }
function startExam() {
  ensureDay(); const ids = [];
  UNITS.forEach((u, i) => ids.push(...shuffle(unitQids(u).slice()).slice(0, EXAM_PER[i])));
  const s = newSess("exam", shuffle(ids).map(mkQ), { deadline: Date.now() + 35 * 6e4 }); begin(s);
  s.tick = setInterval(() => { const el = document.getElementById("timer"), left = s.deadline - Date.now(); if (el) { el.textContent = fmtDur(left); el.classList.toggle("low", left < 5 * 6e4); } if (left <= 0 && sess === s) finish(); }, 1000);
}
function startSpeed() {
  ensureDay();
  const pool = [...new Set([...Object.keys(S.srs).filter(id => ALLQ[id]), ...LESSONS.filter(isUnlocked).flatMap(l => l.qids)])];
  const queue = shuffle(pool.slice());
  const s = newSess("speed", [], { queue, qi: 0, cur: mkQ(queue[0]), deadline: Date.now() + 60000, lock: false, title: "Speed Round" });
  begin(s);
  s.tick = setInterval(() => {
    const left = s.deadline - Date.now(), b = document.getElementById("sbar"), t = document.getElementById("stime");
    if (b) b.style.width = clamp(left / 600, 0, 100) + "%"; if (t) t.textContent = Math.ceil(Math.max(0, left) / 1000) + "s";
    if (left <= 0 && sess === s && !s.lock) finish();
  }, 100);
}

/* ---------- session rendering ---------- */
const PRAISE = ["Nicely done!", "Correct!", "You got it!", "Great job!", "Awesome!", "Exactly right!", "Nailed it!"];
function renderSession() {
  const s = sess; if (s.mode === "speed") { renderSpeed(); return; }
  const it = s.items[s.i], u = it.u || (it.l && it.l.u) || UNITS[0];
  const pct = s.mode === "exam" ? Math.round(100 * s.i / s.items.length) : Math.round(100 * s.cleared / s.goal);
  const right = s.mode === "lesson" ? `<span class="hp">❤️ ${S.hearts}</span>` : s.mode === "exam" ? `<span class="timer" id="timer">${fmtDur(s.deadline - Date.now())}</span>` : `<span class="tag">PRACTICE</span>`;
  let body = "", foot = "";
  const lock = s.state === "feedback";
  if (it.kind === "intro") {
    body = `<div style="text-align:center">${mascot("cheer", 70, "jump")}</div><div class="qlabel"><span class="dot"></span>New lesson</div><div class="intro-title">${esc(it.l.t)}</div><div class="muted">Learn these first, then you'll be quizzed on them.</div>
      ${it.l.intro.map((x, i) => `<div class="intro-card"><b>${i + 1}</b><span>${esc(x)}</span></div>`).join("")}`;
    foot = `<div class="foot"><div class="foot-in"><button class="btn" data-act="next">Got it</button></div></div>`;
  } else if (it.kind === "match") {
    if (!s.m) { const idx = it.pairs.map((_, i) => i); s.m = { L: shuffle(idx.slice()), R: shuffle(idx.slice()), sl: null, sr: null, done: new Set(), badL: null, badR: null }; }
    const m = s.m, tile = (side, i) => { const isL = side === "L", ok = m.done.has(i), sel = isL ? m.sl === i : m.sr === i, bad = isL ? m.badL === i : m.badR === i;
      return `<button class="tile ${isL ? "term" : ""} ${ok ? "ok" : bad ? "bad" : sel ? "sel" : ""}" data-act="tile" data-v="${side}${i}" ${ok ? "disabled" : ""}>${esc(it.pairs[i][isL ? 0 : 1])}</button>`; };
    body = `<div class="qlabel"><span class="dot"></span>Match the pairs</div><div class="qtext" style="font-size:19px">Tap a term, then its meaning</div>
      <div class="match"><div class="mcol">${m.L.map(i => tile("L", i)).join("")}</div><div class="mcol">${m.R.map(i => tile("R", i)).join("")}</div></div>`;
    foot = lock ? fb(true, "All matched!", "", "") : `<div class="foot"><div class="foot-in"><button class="btn" disabled>Check</button></div></div>`;
  } else if (it.kind === "order") {
    const ans = it.picked.map((ix, pos) => `<button class="chipq ${lock ? (ix === pos ? "good" : "bad") : ""}" data-act="unpick" data-v="${pos}" ${lock ? "disabled" : ""}><span class="n">${pos + 1}</span>${esc(it.items[ix])}</button>`).join("");
    const bank = it.bank.map(ix => { const used = it.picked.includes(ix); return `<button class="chipq ${used ? "ghosted" : ""}" data-act="opick" data-v="${ix}" ${used || lock ? "disabled" : ""}>${esc(it.items[ix])}</button>`; }).join("");
    body = `<div class="qlabel"><span class="dot"></span>Put in order</div><div class="qtext">${esc(it.q)}</div>
      <div class="answerline">${ans || `<div class="tiny" style="padding:8px 2px">Tap the items below in the right order. Tap one up here to remove it.</div>`}</div><div class="bank">${bank}</div>`;
    if (lock) foot = s.last ? fb(true, praise(), it.e, "") : fb(false, "Correct order:", it.e, `<div class="orderans">${it.items.map((x, i) => `${i + 1}. ${esc(x)}`).join("<br>")}</div>`);
    else foot = `<div class="foot"><div class="foot-in"><button class="btn" data-act="checkOrder" ${it.picked.length === it.items.length ? "" : "disabled"}>Check</button></div></div>`;
  } else {
    const opt = (o, k) => { let c = ""; if (lock) { if (o === it.ans) c = "good"; else if (k === s.sel) c = "bad"; else c = "dim"; } else if (k === s.sel) c = "sel";
      return `<button class="opt ${c}" data-act="pick" data-v="${k}" ${lock ? "disabled" : ""}><span class="k">${k + 1}</span><span>${esc(o)}</span></button>`; };
    const lbl = s.mode === "exam" ? `Question ${s.i + 1} of ${s.items.length}` : it.tf ? "True or false?" : it.blank ? "Fill in the blank" : "Select the correct answer";
    let q = esc(it.q);
    if (it.blank) { const fill = lock ? it.ans : s.sel != null ? it.opts[s.sel] : ""; const cls = lock ? (s.last ? "good" : "bad") : fill ? "filled" : "";
      q = q.replace("___", `<span class="blank ${cls}">${fill ? esc(fill) : "&nbsp;"}</span>`); }
    body = `<div class="qlabel"><span class="dot"></span>${lbl}<span style="color:var(--sub);font-weight:800;text-transform:none;letter-spacing:0">· D${u.n}</span></div>
      <div class="qtext">${q}</div>${it.tf ? `<div class="tfrow">${it.opts.map(opt).join("")}</div>` : it.opts.map(opt).join("")}`;
    if (s.mode === "exam") foot = `<div class="foot"><div class="foot-in"><button class="btn blue" data-act="examNext" ${s.sel == null ? "disabled" : ""}>${s.i === s.items.length - 1 ? "Finish" : "Next"}</button></div></div>`;
    else if (lock) foot = s.last ? fb(true, praise(), it.e, "") : fb(false, "Correct answer:", it.e, `<div class="fb-ans">${esc(it.ans)}</div>`);
    else foot = `<div class="foot"><div class="foot-in"><button class="btn" data-act="check" ${s.sel == null ? "disabled" : ""}>Check</button></div></div>`;
  }
  const combo = s.mode !== "exam" && s.combo >= 3 ? `<div><span class="combo">🔥 ${s.combo} in a row${s.combo >= 5 ? " · combo bonus!" : ""}</span></div>` : "";
  app.innerHTML = `<div class="lesson" style="${uvars(u)}"><div class="lhead"><button class="x" data-act="quit" aria-label="Quit">✕</button><div class="bar ${s.combo >= 5 ? "hot" : ""}"><i style="width:${pct}%"></i></div>${right}</div>${combo}<div class="lbody">${body}</div>${foot}</div>`;
}
function praise() { const p = PRAISE[Math.floor(Math.random() * PRAISE.length)]; return sess.combo >= 3 ? `${p}<span class="fb-combo">🔥 ${sess.combo}</span>` : p; }
function fb(ok, title, text, ansHtml) {
  return `<div class="foot ${ok ? "good" : "bad"}"><div class="foot-in"><div class="fb"><div class="fb-ic">${mascot(ok ? "cheer" : "sad", 40)}</div><div>
  <div class="fb-title">${title}</div>${ansHtml || ""}${text ? `<div class="fb-text">${esc(text)}</div>` : ""}</div></div>
  <button class="btn ${ok ? "" : "red"}" data-act="next">Continue</button></div></div>`;
}
function renderSpeed() {
  const s = sess, it = s.cur, u = it.u;
  const opt = (o, k) => { let c = ""; if (s.lock) { if (o === it.ans) c = "good"; else if (k === s.sel) c = "bad"; else c = "dim"; }
    return `<button class="opt ${c}" data-act="spick" data-v="${k}" ${s.lock ? "disabled" : ""}><span class="k">${k + 1}</span><span>${esc(o)}</span></button>`; };
  const left = s.deadline - Date.now();
  app.innerHTML = `<div class="lesson" style="${uvars(u)}"><div class="lhead"><button class="x" data-act="quit" aria-label="Quit">✕</button><div class="speedbar"><i id="sbar" style="width:${clamp(left / 600, 0, 100)}%"></i></div><span class="timer" id="stime">${Math.ceil(Math.max(0, left) / 1000)}s</span><span class="score">⚡${s.ok}</span></div>
    ${s.combo >= 3 ? `<div><span class="combo">🔥 ${s.combo} in a row</span></div>` : ""}
    <div class="lbody"><div class="qlabel"><span class="dot"></span>Speed Round · ${it.tf ? "True or false?" : "Quick!"}</div><div class="qtext" style="font-size:19px">${esc(it.q).replace("___", "_____")}</div>
    ${it.tf ? `<div class="tfrow">${it.opts.map(opt).join("")}</div>` : it.opts.map(opt).join("")}</div></div>`;
}

/* ---------- answering ---------- */
function pick(k) { if (!sess || sess.state !== "answer") return; sess.sel = k; sfx("tap"); buzz("light"); renderSession(); }
function onCorrect(s) { s.combo++; s.maxCombo = Math.max(s.maxCombo, s.combo); s.cleared++; sfx("good", s.combo); buzz("success"); }
function onWrong(s, it) {
  s.combo = 0; sfx("bad"); buzz("error");
  if (s.mode === "lesson") loseHeart();
  if (!it.re) s.items.push(Object.assign(it.kind === "order" ? mkOrder(it.id) : mkQ(it.id), { re: true })); else s.cleared++;
}
function check() {
  const s = sess; if (!s || s.state !== "answer") return; const it = s.items[s.i]; if (it.kind !== "mcq" || s.sel == null) return;
  const ok = it.opts[s.sel] === it.ans; s.last = ok; s.state = "feedback";
  if (!it.re) { grade(it.id, ok); ok ? s.ok++ : s.bad++; s.answered++; }
  ok ? onCorrect(s) : onWrong(s, it);
  save(); renderSession();
}
function checkOrder() {
  const s = sess; if (!s || s.state !== "answer") return; const it = s.items[s.i]; if (it.kind !== "order" || it.picked.length !== it.items.length) return;
  const ok = it.picked.every((ix, pos) => ix === pos); s.last = ok; s.state = "feedback";
  if (!it.re) { ok ? s.ok++ : s.bad++; }
  ok ? onCorrect(s) : onWrong(s, it);
  save(); renderSession();
}
function opick(ix) { const s = sess, it = s.items[s.i]; if (s.state !== "answer" || it.picked.includes(ix)) return; it.picked.push(ix); sfx("tap"); buzz("light"); renderSession(); }
function unpick(pos) { const s = sess, it = s.items[s.i]; if (s.state !== "answer") return; it.picked.splice(pos, 1); sfx("tap"); renderSession(); }
function next() {
  const s = sess; if (!s) return; const it = s.items[s.i];
  if (it.kind === "intro") s.cleared++;
  else if (s.state !== "feedback") return;
  if (s.mode === "lesson" && S.hearts <= 0) { outOfHearts(); return; }
  s.i++; s.sel = null; s.state = "answer"; s.m = null;
  if (s.i >= s.items.length) finish(); else { renderSession(); window.scrollTo(0, 0); }
}
function tile(v) {
  const s = sess, m = s.m, it = s.items[s.i]; if (!m || s.state !== "answer") return;
  const side = v[0], i = +v.slice(1); if (m.done.has(i)) return;
  if (side === "L") m.sl = m.sl === i ? null : i; else m.sr = m.sr === i ? null : i;
  m.badL = m.badR = null;
  if (m.sl != null && m.sr != null) {
    if (m.sl === m.sr) { m.done.add(m.sl); sfx("pair"); buzz("light"); }
    else { m.badL = m.sl; m.badR = m.sr; sfx("bad"); buzz("error"); const bl = m.badL, br = m.badR;
      setTimeout(() => { if (sess === s && s.m === m && m.badL === bl && m.badR === br) { m.badL = m.badR = null; renderSession(); } }, 600); }
    m.sl = m.sr = null;
    if (m.done.size === it.pairs.length) { s.state = "feedback"; s.last = true; s.cleared++; setTimeout(() => sfx("good"), 120); }
  } else sfx("tap");
  renderSession();
}
function examNext() {
  const s = sess, it = s.items[s.i]; if (s.sel == null) return;
  const ok = it.opts[s.sel] === it.ans; grade(it.id, ok); ok ? s.ok++ : s.bad++; s.answered++;
  s.answers.push({ id: it.id, chosen: it.opts[s.sel], ok, u: it.u.n });
  s.sel = null; s.i++; save(); if (s.i >= s.items.length) finish(); else { renderSession(); window.scrollTo(0, 0); }
}
function spick(k) {
  const s = sess; if (!s || s.mode !== "speed" || s.lock) return;
  const it = s.cur, ok = it.opts[k] === it.ans; s.sel = k; s.lock = true; s.answered++;
  grade(it.id, ok);
  if (ok) { s.ok++; s.combo++; s.maxCombo = Math.max(s.maxCombo, s.combo); sfx("good", s.combo); buzz("light"); } else { s.bad++; s.combo = 0; sfx("bad"); buzz("error"); }
  renderSpeed();
  setTimeout(() => {
    if (sess !== s) return;
    s.lock = false; s.sel = null; s.qi++;
    if (s.qi >= s.queue.length) { s.queue = shuffle(s.queue); s.qi = 0; }
    s.cur = mkQ(s.queue[s.qi]);
    if (Date.now() < s.deadline) renderSpeed(); else finish();
  }, ok ? 260 : 800);
}
function outOfHearts() {
  view = "nohearts"; sess = null; save();
  app.innerHTML = `<div class="result">${mascot("sad", 96, "shake")}<h1 style="color:var(--red-d)">Out of hearts</h1>
  <div class="muted">Wrong answers cost hearts in lessons. Next heart in ${fmtHM(nextHeartIn())}.<br>Practice is free and earns a heart back.</div><div class="grow"></div>
  <button class="btn blue" data-act="startReview">Practice to earn a heart</button><button class="btn ghost" data-act="refillGo">Refill for 💎 60 (you have ${S.gems})</button><button class="btn plain" data-act="home">End lesson</button></div>`;
}

/* ---------- finishing + celebration chain ---------- */
function finish() {
  const s = sess; if (!s || s.finished) return; s.finished = true; clearInterval(s.tick); closeSheet();
  const graded = s.ok + s.bad, acc = graded ? Math.round(s.ok / graded * 100) : 100, hour = new Date().getHours();
  s.acc = acc; s.time = Date.now() - s.t0;
  let base = 0; const bonus = [];
  if (s.mode === "lesson") {
    base = 10; if (s.bad === 0) bonus.push(["Perfect lesson", 5]);
    if (s.maxCombo >= 10) bonus.push([`Combo ×${s.maxCombo}`, 5]); else if (s.maxCombo >= 5) bonus.push([`Combo ×${s.maxCombo}`, 3]);
    const rec = S.lessons[s.l.id] || { lvl: 0, done: 0, best: 0 }; s.lvlFrom = rec.lvl || 0;
    rec.done = (rec.done || 0) + 1; rec.lvl = Math.min(5, (rec.lvl || 0) + 1); rec.best = Math.max(rec.best || 0, acc); S.lessons[s.l.id] = rec; s.lvlTo = rec.lvl;
    S.c.lessons++; if (s.bad === 0) { S.c.perfect++; S.gems += 5; s.gemsPerfect = 5; }
    if (hour >= 22) S.c.night++; if (hour < 7) S.c.early++;
    S.c.legend = legendCount();
    questBump("lessons", 1); if (s.bad === 0) questBump("perfect", 1); if (acc >= 90) questBump("accuracy", 1);
  } else if (s.mode === "review") {
    base = 5 + Math.round(s.ok / 2); if (S.hearts < MAXH) { S.hearts++; if (S.hearts >= MAXH) S.heartsAt = Date.now(); s.heart = true; }
    S.c.reviews += s.answered; questBump("review", s.answered);
  } else if (s.mode === "speed") {
    base = s.ok; s.newBest = s.ok > S.c.speedBest && s.ok > 0; if (s.newBest) { bonus.push(["New best!", 5]); S.c.speedBest = s.ok; }
    S.c.speedRuns++; questBump("review", s.answered); questBump("speed", s.ok, "max");
  } else {
    base = s.ok; const n = s.items.length, by = {};
    s.answers.forEach(a => { by[a.u] = by[a.u] || { ok: 0, n: 0 }; by[a.u].n++; if (a.ok) by[a.u].ok++; });
    s.by = by; s.pct = Math.round(s.ok / n * 100);
    S.exams.push({ at: Date.now(), ok: s.ok, n, pct: s.pct, code: EXAM_CODE }); if (S.exams.length > 50) S.exams.shift();
    S.c.examBest = Math.max(S.c.examBest, s.pct); questBump("review", s.answered);
  }
  if (s.mode !== "exam") questBump("combo", s.maxCombo, "max");
  let xp = base + bonus.reduce((a, b) => a + b[1], 0); if (boostOn()) { s.boosted = true; xp *= 2; }
  s.base = base; s.bonus = bonus; s.xp = xp;
  const res = addXP(xp); s.goalHit = res.goalHit; s.milestone = res.milestone;
  const lv = levelFor(S.xp) - s.before.lvl; if (lv > 0) S.gems += 10 * lv;
  s.after = snapshot(); s.achs = checkAch();
  save(); sess = null; buildChain(s); sfx("done"); buzz("success");
}
function buildChain(s) {
  const scr = [{ k: "result", s }];
  if (s.after.lvl > s.before.lvl) scr.push({ k: "level", from: s.before.lvl, to: s.after.lvl });
  if (s.goalHit) scr.push({ k: "streak", s });
  if (s.after.qday === s.before.qday) {
    const ch = S.quests.list.map((q, i) => ({ q, i, from: s.before.q[i] || 0 })).filter(x => x.q.p !== x.from || (x.q.done && !x.q.claimed));
    if (ch.length) scr.push({ k: "quests", ch });
  }
  if (s.after.rank && (s.after.rank < s.before.rank || !S.seenLeague)) scr.push({ k: "league", from: s.before.rank, to: s.after.rank });
  if (s.achs.length) scr.push({ k: "ach", list: s.achs });
  if (NB && !S.remindAsked && S.c.lessons >= 1) scr.push({ k: "remind" });
  chain = { scr, i: 0 }; view = "chain"; renderChain();
}
function renderChain() {
  const sc = chain.scr[chain.i]; let h = "";
  const cont = (lbl, cls) => `<div class="grow"></div><button class="btn ${cls || ""}" data-act="chainNext">${lbl || "Continue"}</button>`;
  if (sc.k === "result") h = resultHTML(sc.s, cont);
  else if (sc.k === "level") h = `<div class="result">${confetti()}${mascot("cheer", 110, "jump")}<h1 style="color:#8a4fff">Level ${sc.to}!</h1><div class="muted">You leveled up. +${10 * (sc.to - sc.from)} 💎</div>
    <div class="pbar purple" style="height:16px;margin-top:24px"><i style="width:0%" data-to="100%"></i></div>${cont()}</div>`;
  else if (sc.k === "streak") {
    const st = S.streak, t = dayKey(), mon = weekKey(), ms = sc.s.milestone;
    const days = [...Array(7)].map((_, i) => addDays(mon, i));
    h = `<div class="result">${ms ? confetti() : ""}<div class="bigflame">🔥</div><div class="streaknum" data-count="${st}">${st}</div><h1 style="color:var(--orange);margin-top:4px">day streak!</h1>
      <div class="week7">${days.map((k, i) => `<div><span class="${S.gdays[k] ? "on" : S.frozen[k] ? "ice" : ""} ${k === t ? "today" : ""}">${S.gdays[k] ? "🔥" : S.frozen[k] ? "🧊" : ""}</span>${"MTWTFSS"[i]}</div>`).join("")}</div>
      ${ms ? `<div class="banner gold"><span class="e">🎉</span><span class="grow">${ms.n}-day milestone! +${ms.gems} 💎</span></div>` : ""}
      <div class="muted">${st === 1 ? "A new streak begins! Come back tomorrow to make it 2." : `Practice tomorrow to make it ${st + 1}. 🧊 ${S.freezes} streak freeze${S.freezes === 1 ? "" : "s"} equipped.`}</div>${cont("Continue", "orange")}</div>`;
  }
  else if (sc.k === "quests") {
    h = `<div class="result"><div style="font-size:60px;animation:popin .5s">🎁</div><h1 style="color:var(--blue-d)">Quest progress</h1><div style="margin-top:14px">`;
    sc.ch.forEach(x => h += questRow(x.q, x.i, x.q.p, x.from));
    h += `</div>${S.quests.list.every(q => q.done) && !S.quests.bonus ? `<div class="banner purple"><span class="e">🏅</span><span class="grow">All 3 quests done! Open every chest to get the bonus.</span></div>` : ""}
      <div class="tiny">${sc.ch.some(x => x.q.done && !x.q.claimed) ? "Tap a chest to open it!" : ""}</div>${cont()}</div>`;
  }
  else if (sc.k === "league") {
    const L = S.league, st = standings(), me = st.findIndex(r => r.me), win = st.slice(Math.max(0, me - 2), me + 3);
    const up = sc.from && sc.to < sc.from;
    h = `<div class="result">${tierBadge(L.tier, 84)}<h1 style="color:${TIERS[L.tier].c === "#a8b3bd" ? "#7d8a94" : TIERS[L.tier].c}">${up ? `You moved up to #${sc.to}!` : `You're #${sc.to} in ${TIERS[L.tier].n}`}</h1>
      <div class="muted">${sc.to <= PROMO ? "You're in the promotion zone. Stay there until Sunday!" : `Climb to #${PROMO} to get promoted.`} ⏰ ${fmtHM(weekEnds() - new Date())} left</div>
      <div class="card" style="margin-top:18px;padding:8px;text-align:left">${win.map(r => { const rk = st.indexOf(r) + 1; return `<div class="lrow ${r.me ? "me" : ""}"><span class="rk">${rk}</span><span class="av" style="background:${r.me ? "var(--green)" : avatarColor(r.n)}">${r.me ? "★" : esc(r.n.slice(0, 2).toUpperCase())}</span><span class="nm">${esc(r.me ? "You" : r.n)}</span><span class="xp">${r.xp} XP</span></div>`; }).join("")}</div>${cont()}</div>`;
  }
  else if (sc.k === "ach") {
    h = `<div class="result">${confetti()}<div class="big">🏅</div><h1>Badge${sc.list.length > 1 ? "s" : ""} unlocked!</h1><div style="margin-top:14px">${sc.list.map(x =>
      `<div class="qrow"><span class="qi">${x.a.ic}</span><span class="grow"><div class="qt">${esc(x.a.n)} · Level ${x.lv}</div><div class="tiny">${esc(x.a.d(x.a.tiers[x.lv - 1]))}</div></span><span class="gemreward">+${x.g} 💎</span></div>`).join("")}</div>${cont()}</div>`;
  }
  else if (sc.k === "remind") {
    h = `<div class="result">${mascot("wow", 110, "jump")}<h1 style="color:var(--blue-d)">Want a daily reminder?</h1><div class="muted">I'll nudge you so you never lose your streak, plus a last-chance alert at 9:30 PM if it's at risk.</div>
      <input type="time" id="remindPick" value="${esc(S.settings.remindAt)}" style="max-width:220px;margin:22px auto 0;display:block;text-align:center"><div class="grow"></div>
      <button class="btn" data-act="remindYes">Remind me</button><button class="btn plain" data-act="remindNo">Not now</button></div>`;
  }
  app.innerHTML = h; window.scrollTo(0, 0); animate();
}
function resultHTML(s, cont) {
  if (s.mode === "exam") {
    const p = s.pct, v = p >= 85 ? ["cheer", "Exam-ready pace!", "var(--green-d)"] : p >= 70 ? ["happy", "Getting close", "var(--gold-d)"] : ["sad", "Keep drilling", "var(--blue-d)"];
    const missed = s.answers.filter(a => !a.ok), unans = s.items.length - s.answers.length;
    return `<div class="result">${p >= 85 ? confetti() : ""}<div>${mascot(v[0], 90, "jump")}</div><h1 style="color:${v[2]}">${p}% · ${v[1]}</h1>
      <div class="muted">${s.ok} of ${s.items.length} correct in ${fmtDur(s.time)}${unans ? ` · ${unans} unanswered` : ""}. Aim for 85%+ before booking. +${s.xp} XP</div>
      <div class="card" style="text-align:left;margin-top:20px">${UNITS.map(u => { const b = s.by[u.n] || { ok: 0, n: 0 }, m = b.n ? Math.round(b.ok / b.n * 100) : 0;
        return `<div class="dom" style="${uvars(u)}"><div class="row"><span>${u.n}. ${esc(u.name)}</span><span style="color:${u.t}">${b.ok}/${b.n}</span></div><div class="pbar"><i style="width:0%" data-to="${m}%"></i></div></div>`; }).join("")}</div>
      ${missed.length ? `<h2 class="sec" style="text-align:left">Review your misses</h2><div class="missed">${missed.map(a => { const Q = ALLQ[a.id];
        return `<div class="card"><div class="q">${esc(Q.q.replace(/\s*True or False\?\s*$/, ""))}</div><div class="a y">✕ ${esc(a.chosen)}</div><div class="a c">✓ ${esc(Q.opts[0])}</div><div class="e">${esc(Q.e)}</div></div>`; }).join("")}</div>` : ""}
      ${cont()}</div>`;
  }
  const perfect = s.mode === "lesson" && s.bad === 0, speed = s.mode === "speed";
  const title = speed ? (s.newBest ? "New best score!" : "Time's up!") : s.mode === "lesson" ? (s.lvlTo >= 5 && s.lvlFrom < 5 ? "Legendary! 👑" : perfect ? "Perfect lesson!" : "Lesson complete!") : "Practice complete!";
  const parts = [`${speed ? "Correct answers" : s.mode === "lesson" ? "Lesson" : "Practice"} +${s.base}`].concat(s.bonus.map(b => `${b[0]} +${b[1]}`)).concat(s.boosted ? ["Double XP ×2"] : []);
  return `<div class="result">${confetti()}<div>${mascot("cheer", 100, "jump")}</div><h1>${title}</h1><div class="muted">${esc(s.mode === "lesson" ? s.l.t : s.title || "")}</div>
    <div class="tiles"><div class="rt" style="--c:var(--gold)"><div class="h">Total XP</div><div class="v">⚡<span data-count="${s.xp}">${s.xp}</span></div></div>
      <div class="rt" style="--c:var(--green)"><div class="h">${speed ? "Score" : s.acc >= 90 ? "Amazing" : "Accuracy"}</div><div class="v">${speed ? s.ok : s.acc + "%"}</div></div>
      <div class="rt" style="--c:var(--blue)"><div class="h">${speed ? "Best" : "Time"}</div><div class="v">${speed ? S.c.speedBest : fmtDur(s.time)}</div></div></div>
    <div class="breakdown">${parts.map(esc).join(" · ")}</div>
    ${s.mode === "lesson" ? `<div class="card" style="margin-top:14px;text-align:left"><div class="row"><b>${s.lvlTo >= 5 ? "👑 Legendary" : `Lesson level ${s.lvlTo}/5`}</b><span class="tiny">${s.lvlTo > s.lvlFrom ? "Level up!" : "Max level"}</span></div>
      <div class="pbar ${s.lvlTo >= 5 ? "purple" : "green"}"><i style="width:${s.lvlFrom / 5 * 100}%" data-to="${s.lvlTo / 5 * 100}%"></i></div></div>` : ""}
    ${s.gemsPerfect ? `<div class="banner gold"><span class="e">💎</span><span class="grow">Perfect lesson bonus: +${s.gemsPerfect} gems</span></div>` : ""}
    ${s.heart ? `<div class="banner heart"><span class="e">❤️</span><span class="grow">You earned a heart back (${S.hearts}/${MAXH}).</span></div>` : ""}
    ${s.maxCombo >= 5 ? `<div class="banner fire"><span class="e">🔥</span><span class="grow">Best combo: ${s.maxCombo} in a row</span></div>` : ""}
    ${cont()}</div>`;
}
function animate() {
  requestAnimationFrame(() => requestAnimationFrame(() => { document.querySelectorAll("[data-to]").forEach(el => { el.style.width = el.dataset.to; }); }));
  document.querySelectorAll("[data-count]").forEach(el => {
    const to = +el.dataset.count; if (!(to > 1)) return; const t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 700); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    el.textContent = "0"; requestAnimationFrame(step);
  });
}
function chainNext() {
  const sc = chain.scr[chain.i];
  if (sc.k === "quests") { let g = 0; S.quests.list.forEach((q, i) => g += claimQuest(i)); const b = claimBonus(); if (g || b) { sfx("chest"); toast(`${g ? `+${g} 💎` : ""}${g && b ? " · " : ""}${b || ""}`); } }
  if (sc.k === "league") S.seenLeague = true;
  chain.i++;
  if (chain.i >= chain.scr.length) { chain = null; save(); ACT.home(); return; }
  const k = chain.scr[chain.i].k; sfx(k === "streak" ? "streak" : k === "level" ? "level" : k === "ach" ? "chest" : "tap"); if (k === "streak" || k === "level") buzz("success");
  save(); renderChain();
}
function openChest(i, el) {
  const g = claimQuest(+i); if (!g) return; sfx("chest"); buzz("success");
  const row = el.closest(".qrow"); if (row) { el.outerHTML = `<span class="gemreward">+${g} 💎</span>`; }
  const b = claimBonus(); if (b) toast("🏅 All quests done! " + b);
  save(); if (view !== "chain") render();
}

/* ============================================================
   MAIN RENDER + ACTIONS
   ============================================================ */
function render() {
  if (view === "session") { renderSession(); return; }
  if (view === "chain") { renderChain(); return; }
  regen();
  const body = view === "practice" ? practiceView() : view === "league" ? leagueView() : view === "quests" ? questsView() : view === "profile" ? profileView() : learnView();
  app.innerHTML = header() + `<main>${body}</main>` + nav();
  const di = document.getElementById("examDate"); if (di) di.addEventListener("change", () => { S.settings.examDate = di.value; save(); render(); });
  const ri = document.getElementById("remindAt"); if (ri) ri.addEventListener("change", () => { if (!ri.value) return; S.settings.remindAt = ri.value; nb("setReminder", S.settings.remind, S.settings.remindAt); save(); toast("🔔 Reminder set for " + ri.value); });
  if (view === "league") { const me = document.getElementById("merow"); if (me && me.scrollIntoView) setTimeout(() => me.scrollIntoView({ block: "center", behavior: "smooth" }), 60); }
  drawOverlay();
  if (view === "learn") homeSheets();
}
async function backupCode() {
  const json = JSON.stringify(S); let bytes = new TextEncoder().encode(json), tag = "J";
  if (window.CompressionStream) { try { const st = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip")); bytes = new Uint8Array(await new Response(st).arrayBuffer()); tag = "G"; } catch (e) { } }
  let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return "SPQ1" + tag + ":" + btoa(bin);
}
async function readBackup(code) {
  const m = /^SPQ1([GJ]):([A-Za-z0-9+/=\s]+)$/.exec((code || "").trim()); if (!m) throw new Error("format");
  const bin = atob(m[2].replace(/\s/g, "")); let bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (m[1] === "G") { const st = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")); bytes = new Uint8Array(await new Response(st).arrayBuffer()); }
  const o = JSON.parse(new TextDecoder().decode(bytes)); if (!o || typeof o.xp !== "number") throw new Error("content"); return o;
}
function copyText(t) {
  if (NB && nb("copyText", t)) return Promise.resolve(true);
  return navigator.clipboard ? navigator.clipboard.writeText(t).then(() => true, () => false) : Promise.resolve(false);
}
const ACT = {
  go: v => { view = v; closeSheet(); render(); window.scrollTo(0, 0); },
  home: () => { sess = null; chain = null; view = "learn"; closeSheet(); render(); window.scrollTo(0, 0); },
  lessonSheet: v => lessonSheet(v), startLesson: v => startLesson(v), startReview: () => startReview(), startDomain: v => startDomain(+v),
  startExam: () => startExam(), startSpeed: () => startSpeed(), examInfo: () => examInfoSheet(),
  close: () => closeSheet(), hearts: () => heartsSheet(), streakInfo: () => streakSheet(), shop: () => shopSheet(),
  buy: v => buy(v), repair: () => repairStreak(),
  refillGo: () => { if (S.gems < 60) { toast(`You need ${60 - S.gems} more gems`); return; } S.gems -= 60; S.hearts = MAXH; S.heartsAt = Date.now(); save(); sfx("buy"); toast("❤️ Hearts refilled!"); ACT.home(); },
  claim: (v, b) => openChest(v, b), bonus: () => { const r = claimBonus(); if (r) { sfx("chest"); buzz("success"); toast("🏅 " + r); save(); render(); } },
  dismiss: v => { S.banners = (S.banners || []).filter(b => String(b.id) !== v); save(); render(); },
  dismissMigrated: () => { S.migratedFrom = null; save(); closeSheet(); render(); },
  dismissLeague: () => { S.leagueResult = null; save(); closeSheet(); render(); },
  pick: v => pick(+v), check: () => check(), checkOrder: () => checkOrder(), opick: v => opick(+v), unpick: v => unpick(+v),
  next: () => next(), tile: v => tile(v), examNext: () => examNext(), spick: v => spick(+v), chainNext: () => chainNext(),
  quit: () => openSheet(`<div class="center">${mascot("sad", 70)}<h2>Wait, don't go!</h2><div class="muted" style="margin:6px 0 18px">${sess && sess.mode === "exam" ? "This exam attempt won't be scored." : "You'll lose the XP from this session."} Answers you've already checked still count toward review.</div></div>
    <button class="btn" data-act="close">Keep going</button><button class="btn plain" data-act="quitYes" style="color:var(--red-d)">End session</button>`),
  quitYes: () => { if (sess) clearInterval(sess.tick); save(); ACT.home(); },
  goal: v => { S.settings.goal = +v; save(); render(); },
  sound: () => { S.settings.sound = !S.settings.sound; save(); render(); sfx("good"); },
  haptics: () => { S.settings.haptics = !S.settings.haptics; save(); render(); buzz("success"); },
  remindToggle: () => { S.settings.remind = !S.settings.remind; S.remindAsked = true; nb("setReminder", S.settings.remind, S.settings.remindAt); if (S.settings.remind) nb("requestNotifications"); save(); render(); },
  askNotif: () => nb("requestNotifications"),
  remindYes: () => { const p = document.getElementById("remindPick"); if (p && p.value) S.settings.remindAt = p.value; S.settings.remind = true; S.remindAsked = true;
    nb("setReminder", true, S.settings.remindAt); nb("requestNotifications"); save(); chainNext(); },
  remindNo: () => { S.settings.remind = false; S.remindAsked = true; nb("setReminder", false, S.settings.remindAt); save(); chainNext(); },
  backup: async () => { const code = await backupCode();
    openSheet(`<h2>Back up progress</h2><div class="muted">Copy this code and keep it somewhere safe (a note or an email to yourself). Paste it into Restore to bring your progress back on any device.</div>
      <textarea id="bk" readonly>${esc(code)}</textarea><button class="btn blue" data-act="copyBk">Copy code</button><button class="btn plain" data-act="close">Done</button>`); },
  copyBk: async () => { const t = document.getElementById("bk"); const ok = t && await copyText(t.value); if (!ok && t) { t.select(); } toast(ok ? "📋 Backup code copied" : "Select the code and copy it"); },
  restore: () => openSheet(`<h2>Restore progress</h2><div class="muted">Paste a backup code. This replaces everything on this device.</div><textarea id="rs" placeholder="SPQ1…"></textarea>
    <button class="btn red" data-act="restoreGo">Replace my progress</button><button class="btn plain" data-act="close">Cancel</button>`),
  restoreGo: async () => { const t = document.getElementById("rs"); try { const o = await readBackup(t ? t.value : ""); S = normalize(o); ensureDay(); save();
      nb("setReminder", S.settings.remind, S.settings.remindAt); closeSheet(); toast("✅ Progress restored"); ACT.home(); } catch (e) { toast("That code didn't work. Check you copied all of it."); buzz("error"); } },
  resetAsk: () => openSheet(`<h2>Reset all progress?</h2><div class="muted" style="margin:6px 0 18px">This clears XP, streaks, gems, lessons, league and review history. You can't undo it.</div><button class="btn red" data-act="resetYes">Reset everything</button><button class="btn ghost" data-act="close">Cancel</button>`),
  resetYes: () => { const keep = S.settings; S = defState(); S.settings = keep; ensureDay(); save(); closeSheet(); view = "learn"; render(); }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (!b || b.disabled) return; const f = ACT[b.dataset.act]; if (f) { e.preventDefault(); f(b.dataset.v, b); } });
document.addEventListener("keydown", e => {
  if (overlay) return;
  if (view === "chain" && e.key === "Enter") { e.preventDefault(); chainNext(); return; }
  if (view !== "session" || !sess) return;
  if (sess.mode === "speed") { if (/^[1-4]$/.test(e.key) && +e.key <= sess.cur.opts.length) spick(+e.key - 1); return; }
  const it = sess.items[sess.i];
  if (it.kind === "mcq" && sess.state === "answer" && /^[1-9]$/.test(e.key) && +e.key <= it.opts.length) pick(+e.key - 1);
  else if (e.key === "Enter") { e.preventDefault(); if (sess.mode === "exam") examNext(); else if (it.kind === "mcq" && sess.state === "answer") check(); else if (it.kind === "order" && sess.state === "answer") checkOrder(); else next(); }
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") window.__resume(); });
setInterval(() => { const el = document.getElementById("boostT"); if (!el) return; const left = S.boostUntil - Date.now(); if (left <= 0) { if (view !== "session" && view !== "chain") render(); } else el.textContent = fmtDur(left); }, 1000);

/* ---------- Android hooks ---------- */
window.__back = function () {
  if (overlay) { closeSheet(); return true; }
  if (view === "session" && sess) { ACT.quit(); return true; }
  if (view === "chain") { chainNext(); return true; }
  if (view === "nohearts") { ACT.home(); return true; }
  if (view !== "learn") { ACT.go("learn"); return true; }
  return false;
};
window.__openReview = function () { if (view === "session" || view === "chain") return; startReview(); };
window.__resume = function () { const ch = ensureDay(); if (regen() || ch) save(); if (view !== "session" && view !== "chain" && view !== "nohearts") render(); };
window.__notifResult = function (ok) { toast(ok ? "🔔 Reminders are on!" : "Notifications are blocked. Allow them in Android Settings → Apps → Sec+ Quest."); if (view === "profile") render(); };
window.__spq = { get state() { return S; }, get session() { return sess; }, get chain() { return chain; }, get view() { return view; }, finish: () => finish(), ensureDay: () => ensureDay(), normalize: o => normalize(o), myRank: () => myRank() };

/* ---------- start ---------- */
ensureDay(); regen(); save();
nb("setReminder", S.settings.remind, S.settings.remindAt);
render();
if (location.hash === "#review") { try { history.replaceState(null, "", location.pathname); } catch (e) { } startReview(); }
initCloud();
