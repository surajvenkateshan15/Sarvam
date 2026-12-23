// Security-rule tests. Run with `npm test` (starts the Firestore emulator).
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, increment, serverTimestamp, collection, addDoc } from 'firebase/firestore';

let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-sarvam', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins/boss'), { name: 'Organiser', role: 'super' });
    await setDoc(doc(db, 'admins/coord1'), { name: 'Coordinator', role: 'coord' });
    await setDoc(doc(db, 'public/live'), { scores: {}, announcements: [], awards: {}, settings: {} });
    await setDoc(doc(db, 'public/hype'), { total: 5, dept: { cse: 3, ece: 2 } });
  });
});

const as = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const scoreUpdate = (item, values) => ({ [`scores.${item}`]: values, lastItem: item, updatedAt: serverTimestamp(), updatedBy: 'x' });
function voteBatch(db, uid, dept, { totalBy = 1, deptKey = dept, deptBy = 1 } = {}) {
  const b = writeBatch(db);
  b.set(doc(db, 'votes', uid), { dept, at: serverTimestamp() });
  b.update(doc(db, 'public/hype'), { total: increment(totalBy), [`dept.${deptKey}`]: increment(deptBy) });
  return b.commit();
}
async function readHype() {
  let h;
  await env.withSecurityRulesDisabled(async (ctx) => { h = (await getDoc(doc(ctx.firestore(), 'public/hype'))).data(); });
  return h;
}

test('anyone can read the public docs', async () => {
  await assertSucceeds(getDoc(doc(as(null), 'public/live')));
  await assertSucceeds(getDoc(doc(as(null), 'public/hype')));
});

test('non-admin cannot write scores', async () => {
  await assertFails(updateDoc(doc(as('rand'), 'public/live'), scoreUpdate('volleyball', { cse: 10 })));
  await assertFails(updateDoc(doc(as(null), 'public/live'), scoreUpdate('volleyball', { cse: 10 })));
});

test('coordinator can save one event score', async () => {
  await assertSucceeds(updateDoc(doc(as('coord1'), 'public/live'), scoreUpdate('volleyball', { cse: 10, ece: 7.5, mech: -5 })));
});

test('bad score values are rejected', async () => {
  const db = as('coord1');
  await assertFails(updateDoc(doc(db, 'public/live'), scoreUpdate('volleyball', { cse: 'ten' })));
  await assertFails(updateDoc(doc(db, 'public/live'), scoreUpdate('volleyball', { cse: 5000 })));
  await assertFails(updateDoc(doc(db, 'public/live'), scoreUpdate('volleyball', { xyz: 1 })));
});

test('a save may only change the item it names', async () => {
  await assertFails(updateDoc(doc(as('coord1'), 'public/live'), { 'scores.kabaddi': { cse: 1 }, lastItem: 'volleyball', updatedAt: serverTimestamp(), updatedBy: 'x' }));
});

test('coordinator can update announcements, awards and dates', async () => {
  const db = as('coord1');
  await assertSucceeds(updateDoc(doc(db, 'public/live'), { announcements: [{ id: 'a1', t: 'Hi', b: 'Msg', urgent: false, d: '2026-12-20' }], updatedAt: serverTimestamp(), updatedBy: 'x' }));
  await assertSucceeds(updateDoc(doc(db, 'public/live'), { awards: { 0: 'cse' }, updatedAt: serverTimestamp(), updatedBy: 'x' }));
  await assertSucceeds(updateDoc(doc(db, 'public/live'), { settings: { mainDate: '2027-01-07T00:00', djDate: null }, updatedAt: serverTimestamp(), updatedBy: 'x' }));
});

test('a valid vote counts exactly once', async () => {
  await assertSucceeds(voteBatch(as('v1'), 'v1', 'cse'));
  const h = await readHype();
  if (h.total !== 6 || h.dept.cse !== 4 || h.dept.ece !== 2) throw new Error('counter wrong: ' + JSON.stringify(h));
});

test('the same browser cannot vote twice', async () => {
  await assertSucceeds(voteBatch(as('v1'), 'v1', 'cse'));
  await assertFails(voteBatch(as('v1'), 'v1', 'cse'));
});

test('vote cannot add more than one', async () => {
  await assertFails(voteBatch(as('v1'), 'v1', 'cse', { totalBy: 2, deptBy: 2 }));
  await assertFails(voteBatch(as('v1'), 'v1', 'cse', { totalBy: 1, deptBy: 2 }));
});

test('vote cannot credit a different department', async () => {
  await assertFails(voteBatch(as('v1'), 'v1', 'cse', { deptKey: 'ece' }));
});

test('counter cannot move without a vote doc', async () => {
  await assertFails(updateDoc(doc(as('v1'), 'public/hype'), { total: increment(1), 'dept.cse': increment(1) }));
});

test('unknown department and signed-out votes are rejected', async () => {
  await assertFails(voteBatch(as('v1'), 'v1', 'xyz'));
  await assertFails(voteBatch(as(null), 'anon', 'cse'));
  await assertFails(voteBatch(as('v1'), 'someoneElse', 'cse'));
});

test('first vote works when the hype doc does not exist yet', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await deleteDoc(doc(ctx.firestore(), 'public/hype')); });
  const db = as('v1');
  const b = writeBatch(db);
  b.set(doc(db, 'votes/v1'), { dept: 'rai', at: serverTimestamp() });
  b.set(doc(db, 'public/hype'), { total: increment(1), dept: { rai: increment(1) } }, { merge: true });
  await assertSucceeds(b.commit());
  const h = await readHype();
  if (h.total !== 1 || h.dept.rai !== 1) throw new Error('counter wrong: ' + JSON.stringify(h));
});

test('votes are private and permanent', async () => {
  await voteBatch(as('v1'), 'v1', 'cse');
  await assertSucceeds(getDoc(doc(as('v1'), 'votes/v1')));
  await assertFails(getDoc(doc(as('v2'), 'votes/v1')));
  await assertFails(deleteDoc(doc(as('v1'), 'votes/v1')));
  await assertFails(updateDoc(doc(as('v1'), 'votes/v1'), { dept: 'ece' }));
});

test('only the organiser can manage admins', async () => {
  await assertFails(setDoc(doc(as('coord1'), 'admins/new1'), { name: 'X', role: 'coord' }));
  await assertFails(setDoc(doc(as('rand'), 'admins/rand'), { name: 'Me', role: 'super' }));
  await assertSucceeds(setDoc(doc(as('boss'), 'admins/new1'), { name: 'X', role: 'coord' }));
  await assertFails(setDoc(doc(as('boss'), 'admins/new2'), { name: 'X', role: 'king' }));
  await assertSucceeds(deleteDoc(doc(as('boss'), 'admins/new1')));
  await assertSucceeds(getDoc(doc(as('rand'), 'admins/rand'))); // own (missing) record: lets the page say "not an admin"
  await assertFails(getDoc(doc(as('rand'), 'admins/boss')));
  await assertSucceeds(getDoc(doc(as('coord1'), 'admins/boss')));
});

test('change log is append-only and signed', async () => {
  const db = as('coord1');
  const ok = { at: serverTimestamp(), uid: 'coord1', name: 'Coordinator', action: 'score', item: 'volleyball', before: null, after: { cse: 1 } };
  const ref = await addDoc(collection(db, 'log'), ok);
  await assertFails(addDoc(collection(db, 'log'), { ...ok, uid: 'boss' }));
  await assertFails(addDoc(collection(as('rand'), 'log'), { ...ok, uid: 'rand' }));
  await assertFails(updateDoc(doc(db, 'log', ref.id), { action: 'changed' }));
  await assertFails(deleteDoc(doc(as('boss'), 'log', ref.id)));
  await assertFails(getDoc(doc(as('rand'), 'log', ref.id)));
  await assertSucceeds(getDoc(doc(as('boss'), 'log', ref.id)));
});

test('organiser can correct the hype counter, coordinator cannot', async () => {
  await assertSucceeds(setDoc(doc(as('boss'), 'public/hype'), { total: 0, dept: {} }));
  await assertFails(setDoc(doc(as('coord1'), 'public/hype'), { total: 999, dept: {} }));
});

test('unknown collections are closed', async () => {
  await assertFails(setDoc(doc(as('boss'), 'other/x'), { a: 1 }));
});
