// SARVAM 2027 — live data layer. The only file that talks to Firebase.
// Loaded by index.html with a dynamic import() so the page still works if this fails.
// Local testing against the emulator: open http://localhost:<port>/?emu  (run `npm run emu`).
const V = '13.5.1', CDN = `https://www.gstatic.com/firebasejs/${V}/`;
const { initializeApp } = await import(CDN + 'firebase-app.js');
const F = await import(CDN + 'firebase-firestore.js');

const EMU = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emu');
// Hype count: every 30 s for the first 5 minutes a tab is in view, then every 2 minutes
// (a tab left open through a long match would otherwise burn the free daily reads).
const HYPE_FAST_MS = 30000, HYPE_SLOW_MS = 120000, HYPE_FAST_FOR_MS = 5 * 60000;
let app, db, A = null, AU = null, H = {}, me = null;

// The listener and the hype poll report separately; the page sees the worse of the two.
const errs = { live: null, poll: null };
function status(kind, e) {
  errs[kind] = e || null;
  const x = errs.live || errs.poll;
  H.onStatus && H.onStatus(x ? { ok: false, quota: x.code === 'resource-exhausted', msg: x.code || String(x) } : { ok: true, quota: false });
}
const ms = (t) => (t && t.toMillis ? t.toMillis() : t || null);

/** Start the live listener (public/live) and the hype poll (public/hype). */
export function init(cfg, handlers) {
  H = handlers || {};
  app = initializeApp(EMU ? { projectId: 'demo-sarvam', apiKey: 'demo-key', authDomain: 'localhost' } : cfg);
  db = F.getFirestore(app);
  if (EMU) F.connectFirestoreEmulator(db, '127.0.0.1', 8080);

  let unsub = null, lastPoll = 0, visibleSince = Date.now(), timer = null;
  const attach = () => {
    if (unsub) return;
    unsub = F.onSnapshot(F.doc(db, 'public', 'live'), { includeMetadataChanges: true }, (s) => {
      // Offline, the SDK reports the doc from its (empty) cache as "missing". Never let that
      // replace the page's own saved copy: only trust a "missing" answer from the server.
      if (s.metadata.fromCache && !s.exists()) return status('live', { code: 'unavailable' });
      const d = s.exists() ? s.data({ serverTimestamps: 'estimate' }) : null;
      if (d) d.updatedAt = ms(d.updatedAt);
      H.onLive && H.onLive(d);
      status('live', s.metadata.fromCache ? { code: 'unavailable' } : null);
    }, (e) => { unsub = null; status('live', e); setTimeout(() => !document.hidden && attach(), 60000); });
  };
  const detach = () => { if (unsub) { unsub(); unsub = null; } };
  const nextPoll = () => { clearTimeout(timer); timer = setTimeout(poll, Date.now() - visibleSince < HYPE_FAST_FOR_MS ? HYPE_FAST_MS : HYPE_SLOW_MS); };
  const poll = async () => {
    if (document.hidden) return;
    lastPoll = Date.now();
    try {
      const s = await F.getDoc(F.doc(db, 'public', 'hype'));
      H.onHype && H.onHype(s.exists() ? s.data() : { total: 0, dept: {} });
      status('poll', null);
    } catch (e) { status('poll', e); }
    nextPoll();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { detach(); clearTimeout(timer); }
    else { visibleSince = Date.now(); attach(); if (Date.now() - lastPoll > HYPE_FAST_MS) poll(); else nextPoll(); }
  });
  attach(); poll();
}

async function auth() {
  if (!A) {
    AU = await import(CDN + 'firebase-auth.js');
    A = AU.getAuth(app);
    if (EMU) AU.connectAuthEmulator(A, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  await A.authStateReady();
  return A;
}

/** Cast this browser's one hype vote. */
export async function vote(dept) {
  try {
    const a = await auth();
    if (!a.currentUser) await AU.signInAnonymously(a);
    const uid = a.currentUser.uid, b = F.writeBatch(db);
    b.set(F.doc(db, 'votes', uid), { dept, at: F.serverTimestamp() });
    b.set(F.doc(db, 'public', 'hype'), { total: F.increment(1), dept: { [dept]: F.increment(1) } }, { merge: true });
    await b.commit();
    return 'ok';
  } catch (e) {
    if (e.code === 'resource-exhausted') return 'quota';
    if (e.code === 'auth/too-many-requests') return 'busy';   // per-IP sign-up limit (campus Wi-Fi)
    if (e.code === 'permission-denied' && (await hasVoted().catch(() => false))) return 'already';
    console.warn('vote failed', e); return 'error';
  }
}

/** Department this browser already voted for, or false. Only call when the browser has signed in before. */
export async function hasVoted() {
  const a = await auth();
  if (!a.currentUser) return false;
  const s = await F.getDoc(F.doc(db, 'votes', a.currentUser.uid));
  return s.exists() ? s.data().dept : false;
}

/* ---------------- admin ---------------- */
export async function signIn(email, pass) { const a = await auth(); return AU.signInWithEmailAndPassword(a, email, pass); }
export async function signOut() { const a = await auth(); me = null; return AU.signOut(a); }

/** cb({uid,email,name,role}) for an admin, cb({uid,email,role:null}) for a non-admin, cb(null) when signed out. */
export async function onAdmin(cb) {
  const a = await auth();
  AU.onAuthStateChanged(a, async (u) => {
    if (!u || u.isAnonymous) { me = null; return cb(null); }
    try {
      const s = await F.getDoc(F.doc(db, 'admins', u.uid));
      me = s.exists() ? { uid: u.uid, email: u.email, ...s.data() } : null;
      if (me) await ensureLive();
      cb(me || { uid: u.uid, email: u.email, role: null });
    } catch (e) { cb({ uid: u.uid, email: u.email, role: null, error: e.code }); }
  });
}

async function ensureLive() {
  const r = F.doc(db, 'public', 'live');
  if ((await F.getDoc(r)).exists()) return;
  await F.setDoc(r, { scores: {}, announcements: [], awards: {}, settings: {}, lastItem: '', updatedAt: F.serverTimestamp(), updatedBy: me.name });
}

function logEntry(b, action, item, before, after) {
  b.set(F.doc(F.collection(db, 'log')), { at: F.serverTimestamp(), uid: me.uid, name: me.name, action, item, before: before ?? null, after: after ?? null });
}
function need() { if (!me) throw Object.assign(new Error('Not signed in as an admin'), { code: 'permission-denied' }); }

/** Replace one item's scores (values: {deptId:number}) and log it. */
export async function saveScore(itemId, values, itemName, before) {
  need(); const b = F.writeBatch(db);
  b.update(F.doc(db, 'public', 'live'), { [`scores.${itemId}`]: values, lastItem: itemId, updatedAt: F.serverTimestamp(), updatedBy: me.name });
  logEntry(b, 'score', itemName, before, values);
  return b.commit();
}

/** Replace announcements | awards | settings and log it. */
export async function saveField(field, value, action, before) {
  need(); const b = F.writeBatch(db);
  b.update(F.doc(db, 'public', 'live'), { [field]: value, updatedAt: F.serverTimestamp(), updatedBy: me.name });
  logEntry(b, action, field, before, value);
  return b.commit();
}

export async function getLog(n = 100) {
  const q = F.query(F.collection(db, 'log'), F.orderBy('at', 'desc'), F.limit(n));
  return (await F.getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data(), at: ms(d.data().at) }));
}
export async function getAdmins() { return (await F.getDocs(F.collection(db, 'admins'))).docs.map((d) => ({ uid: d.id, ...d.data() })); }
export async function addAdmin(uid, name, role) {
  need(); const b = F.writeBatch(db);
  b.set(F.doc(db, 'admins', uid), { name, role }); logEntry(b, 'admin-add', name, null, { uid, role });
  return b.commit();
}
export async function removeAdmin(uid, name) {
  need(); const b = F.writeBatch(db);
  b.delete(F.doc(db, 'admins', uid)); logEntry(b, 'admin-remove', name, { uid }, null);
  return b.commit();
}
export async function setHype(h, before) {
  need(); const b = F.writeBatch(db);
  b.set(F.doc(db, 'public', 'hype'), h); logEntry(b, 'hype-correct', 'hype', before, h);
  return b.commit();
}
export const isEmulator = EMU;
