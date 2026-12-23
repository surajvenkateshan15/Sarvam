# SARVAM Firebase live data — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the browser-only prototype store with Firestore, for a live leaderboard, admin score entry, a shared hype counter and announcements/trophies/dates. Make registration redirect to forms.

**Architecture:**
- `index.html` stays the single page, with no build step.
- A new ES module, `js/live.js`, owns every Firebase call. `index.html` loads it with a dynamic `import()` inside try/catch and renders from a cached snapshot when it fails.
- Integrity is enforced by `firestore.rules`, which are tested with `@firebase/rules-unit-testing` on the local emulator.

**Tech stack:** Firebase JS SDK 12.x (modular, from gstatic), firebase-tools (emulator), node:test.

**Spec:** `docs/superpowers/specs/2026-12-17-firebase-live-data-design.md`

## Global Constraints
- The Spark plan only, with no Cloud Functions.
- Department ids are exactly `cse ece cce mech aids rai cys`.
- Score values are numbers in [-1000, 1000].
- The hype count is refreshed by polling every 30 s while the tab is visible. There is no listener on `public/hype`.
- `public/live` has a single `onSnapshot` listener, which detaches while the tab is hidden.
- The emulator is used only when the host is localhost and the URL has `?emu`.

## Review Focus
1. **Firebase CDN blocked or offline.** The page must render fully from the `localStorage` cache, with a "showing last known results" note.
2. **Quota exhausted** (`resource-exhausted`). The note says the data resumes at 1:30 PM IST, and voting shows a friendly toast.
3. **A double vote from a second tab in the same browser.** The rules reject it, and the UI shows "already voted" rather than an error.
4. **An admin typing a blank or a non-number.** Blank means 0. Anything non-numeric or out of range blocks Save with a message.
5. **Two admins saving different events at the same time.** Each change survives, because writes are field-path updates.

---

### Task 1: Rules + emulator + tests
**Files:**
- Create: `firebase.json`, `firestore.rules`, `package.json`, `tests/rules.test.mjs`, `.gitignore`

- [ ] Write the tests. Each should pass:
  1. Anyone can read `public/live` and `public/hype`.
  2. A non-admin cannot write `public/live`.
  3. A coord can update `scores.volleyball`.
  4. A coord cannot write a non-number or out-of-range score.
  5. A vote batch succeeds.
  6. A second vote from the same uid fails.
  7. A +2 vote fails.
  8. A vote for cse that increments ece fails.
  9. A hype increment without a vote doc fails.
  10. An unauthenticated vote fails.
  11. A coord cannot write `admins`; a super can.
  12. A log entry cannot be updated or deleted.
  13. A log entry with a foreign uid fails.
  14. A super can set the hype count freely.
- [ ] `npm test` fails (no rules yet), then write `firestore.rules`, then `npm test` passes. Commit.

### Task 2: `js/live.js` data layer
**Produces:**
- `init(cfg, {onLive, onHype, onStatus})`
- `vote(deptId) → 'ok'|'already'|'quota'|'error'`
- `hasVoted()`
- `signIn(email, pass)`
- `signOut()`
- `onAdmin(cb)` — called with `{uid, email, name, role}` or `null`
- `saveScore(itemId, values, itemName)`
- `saveField(field, value, action)`
- `getLog(n)`
- `getAdmins()`
- `addAdmin(uid, name, role)`
- `removeAdmin(uid)`
- `setHype(h)`

Each admin write is a batch: the update to `public/live` (with `updatedAt` and `updatedBy`) plus a `log` doc.

### Task 3: Leaderboard + content wiring in `index.html`
- Add `CFG.firebase`.
- The `live` state is cached in `sarvam27.live`.
- Totals cover every category. Add Sports and Cultural tabs.
- Remove the max-points note and the demo badge.
- Announcements, awards and dates read from `live`.
- The offline/quota note goes in `#lbNote`.

### Task 4: Admin panel rewrite
- Show a sign-in form.
- **Tabs:** Scores · Announcements · Trophies · Dates · Change log · Admins (super).
- **Scores tab:** one number per department, prefilled, saved with "Save & publish".

### Task 5: Hype
- Voting goes through `live.vote`, with an optimistic update.
- The voted flag is cached in `sarvam27.voted`.
- "Someone joined" fires on poll increases.

### Task 6: Links + remove the prototype form
- Update the 6 URLs.
- Events with no link show a "Registration opens soon" toast.
- Remove `#rgM`, the registrations fact, and the `#register=` route (redirect instead).

### Task 7: Images
- Convert the 3 heavy PNGs to WebP and update the references.
- Keep the first-visit page weight under 1.5 MB.

### Task 8: Verify + `SETUP.md`
- Write `SETUP.md` with the Firebase console steps.
- Run a full browser check on the emulator, including with the CDN blocked.
