// Seeds the LOCAL emulator only (never the real project) with two test admins.
// Run after `npm run emu`:  node scripts/seed-emulator.mjs
// Test logins (emulator only): organiser@test.local / test-pass-1  ·  coord@test.local / test-pass-2
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key';
const FS = 'http://127.0.0.1:8080/v1/projects/demo-sarvam/databases/(default)/documents';
async function user(email, password) {
  const r = await fetch(AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  const j = await r.json(); if (!j.localId) throw new Error(JSON.stringify(j)); return j.localId;
}
async function put(path, fields) {
  const r = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ fields }) });
  if (!r.ok) throw new Error(await r.text());
}
const S = (v) => ({ stringValue: v });
const boss = await user('organiser@test.local', 'test-pass-1');
const coord = await user('coord@test.local', 'test-pass-2');
await put(`admins/${boss}`, { name: S('Test Organiser'), role: S('super') });
await put(`admins/${coord}`, { name: S('Test Coordinator'), role: S('coord') });
console.log('Seeded emulator admins:', { boss, coord });
