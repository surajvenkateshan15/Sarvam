# SARVAM 2027 — Firebase live data (design)

Date: 2026-12-17 · Status: awaiting approval

## Why

The site (`index.html`, one static file) is a prototype. Hype votes, scores, announcements and the admin panel are all saved in each visitor's own browser, so nobody sees anyone else's data, and anyone can open `#admin`. Volleyball starts on **21 Dec 2026**. By then students need to see a shared live leaderboard and hype counter, and the organiser needs a secure place to enter scores. Registration should send students to the official Microsoft Forms.

## Goals

1. **Live department leaderboard.** Shared by everyone. When an admin saves, every open screen updates within about a second.
2. **Admin score entry.** Any number, for every event and department. It goes live on save, with no approval step. A permanent change log records who changed what.
3. **Shared hype counter.** One vote per browser, with a department picked. The count can't be inflated by editing the database directly.
4. **Registration redirects.** Each event's Register button opens its form in a new tab.
5. **Multiple admins.** The organiser can add coordinators later without changing code.
6. **Runs on any static host** (Amrita IT's servers, GitHub Pages, anything). No build step.

## Non-goals (for now)

- Amrita Microsoft (Outlook) sign-in for students. It needs an app registered in Amrita's Microsoft system and IT approval. This is a later upgrade.
- Counting form registrations on the site. Microsoft Forms keeps those.
- Bot protection (App Check). This can be added later if hype votes are abused.

## Anti-goals (failures even if it "works")

- Any cost. It must stay on the free Firebase plan (Spark), with no billing account.
- A blank or broken page when Firebase is slow, blocked or over quota.
- A visitor being able to change scores or set the hype count.

## Constraints (Spark plan)

Firestore allows 50,000 reads/day and 20,000 writes/day. Quotas reset at about 1:30 PM IST. Realtime Database is rejected because it refuses the 101st simultaneous connection. Cloud Functions are not available on Spark, so all integrity checks live in **security rules**.

## Approaches considered

| Approach | Verdict |
|---|---|
| **Firestore + security rules, browser talks to it directly** | **Chosen.** Free. Real-time listeners. Rules can enforce one vote and +1-only. |
| Realtime Database | Rejected. Spark caps it at 100 simultaneous connections. |
| Firestore + Cloud Functions to count votes | Rejected. Needs the paid Blaze plan. |
| Instant (real-time) hype counter | Rejected. Each vote × every open screen = reads. 2,000 votes × 500 viewers ≈ 1M reads. The count refreshes every 30 s instead. |

## Decisions (user)

- Free only. Students have Amrita Outlook accounts (`…@ch.students.amrita.edu`).
- Admins: start with the organiser; coordinators can be added later.
- Scores: free-form numbers. **Sports count** toward the overall total.
- No approval step; saving publishes.
- Hype: one vote per browser at launch (anonymous). Amrita sign-in later.
- Admin login: email + password accounts created by the organiser in the Firebase console.
- Hosting before the Amrita subdomain: GitHub Pages, with the three heavy images compressed.
- New form links: Volleyball, Kabaddi, Basketball (Girls), Basketball (Boys), Throwball (Girls), Football tournament (`footballt`).

## Calls made by Claude (correct any)

- Existing links stay for Cricket, Pongal Making, Tug of War, Culturals, the general Register button and Volunteer. Events with no link show "Registration opens soon". The built-in browser-only registration form is removed.
- The "Registrations" number on the home page is removed. The site can't count Microsoft Forms submissions.
- Announcements, trophies and festival dates also move to Firebase, edited from the admin panel. They share one public document with the scores, so it costs no extra reads.
- Prototype-only admin features are removed: the role dropdown, approval workflow, demo data, "clear registrations".
- Admins are listed by their Firebase **UID**, not email. That way nobody can sign up with a coordinator's email and gain access before the coordinator's account exists.
- Two admin levels:
  - **Organiser** (super) adds and removes coordinators and can correct the hype count.
  - **Coordinator** edits scores, announcements, trophies and dates.
- Leaderboard tabs: Overall · Sports · Fun Games · Traditional · Cultural · Attire · Audience. Score rows are every event plus "Department attire" and "Audience participation". Any value is allowed between −1000 and 1000, including decimals, so penalties are possible.

## Design

### Data (Firestore)

```
public/live   (one doc, everyone reads, admins write)
  scores:   { <eventId|attire|audience>: { <deptId>: number } }
  announcements: [ {id, t, b, urgent, d} ]   // newest first, max 50
  awards:   { <awardIndex>: deptId }
  settings: { mainDate, djDate }
  updatedAt: timestamp, updatedBy: string

public/hype   (one doc, everyone reads)
  total: number, dept: { <deptId>: number }

votes/{uid}   (one per anonymous browser user)
  dept: deptId, at: timestamp

admins/{uid}  { name, role: 'super'|'coord' }
log/{auto}    { at, uid, name, action, item, before, after }   // admins create + read only, never edit/delete
```

### Security rules (summary)

- `public/live`:
  - Anyone may read.
  - Only users in `admins` may update. `scores` values must be numbers, and `updatedAt == request.time`.
- `public/hype`:
  - Anyone may read.
  - An update is allowed only if, in the same batch, `votes/{auth.uid}` is being created (`!exists` before, `existsAfter`).
  - `total` must go up by exactly 1.
  - Only `dept[thatVote.dept]` may change, by exactly 1.
  - The organiser may set it freely (to correct it).
- `votes/{uid}`:
  - Created only by that signed-in user.
  - `dept` must be one of the 7 department ids.
  - Never updated or deleted by clients.
  - Readable only by its owner.
- `admins`: readable by admins; written only by the organiser.
- `log`: created by admins with `uid == auth.uid`; read by admins; never updated or deleted.
- Everything else is denied.

The rules are tested with `@firebase/rules-unit-testing` against the local emulator. That needs Java 21 (this machine has 17, so it gets installed). The tests cover:
- double votes
- +2 votes
- voting for one dept while incrementing another
- non-admin score writes
- log tampering

### Page behaviour

- **Loading Firebase:**
  - The SDK is loaded from the gstatic CDN with a dynamic `import()` inside try/catch.
  - If it fails (campus Wi-Fi block, offline), the site keeps working with the last cached data.
  - Every snapshot is cached in `localStorage`.
- **Leaderboard and content:**
  - One `onSnapshot` listener on `public/live`.
  - It detaches when the tab is hidden and reattaches when visible.
  - The leaderboard, schedule date line, announcements and trophies render from it.
  - "Updated <time>" comes from `updatedAt`.
- **Hype:**
  - `getDoc(public/hype)` runs on load, then every 30 s while the tab is visible.
  - **Voting:**
    1. Click Vote.
    2. Anonymous sign-in, which happens only now, not on page load.
    3. One batch: create `votes/{uid}` + `increment(1)` on `total` and `dept.<id>`.
    4. The number goes up straight away for the voter.
  - **"Already voted"** comes from a `localStorage` flag. If the flag is missing but the browser is still signed in, it is confirmed with one read of `votes/{uid}`.
  - Existing animations and milestone toasts are kept. "Someone just joined" fires when a poll shows a higher number.
- **Quota or offline banner:** if reads fail, a small note says "Live updates paused — showing last known results". If the error is a quota error, the note adds "resumes at 1:30 PM IST".
- **Admin (`#admin`):**
  - A sign-in form (email + password).
  - After login, the user must be in `admins/{uid}`; otherwise "Not an admin" is shown.
  - Tabs:
    - **Scores:** pick an event, type a number per department, Save. The update is a field-path update (`scores.<eventId>`) plus a log entry, in one batch, so two admins editing different events never overwrite each other.
    - **Announcements**, **Trophies**, **Dates**, **Change log**.
    - **Admins:** organiser only. Add or remove by UID + name.
  - The current values are always shown before saving.
- **Registration:** `openReg(id)` opens `event.form` in a new tab, or shows "Registration opens soon". The header "Register Now" keeps its general form link.

### Read budget (worst realistic day)

| Source | Estimate |
|---|---|
| Live doc: 1,500 page loads + 50 saves × ~300 open screens | ~16,500 |
| Hype polls: 1,500 visits × avg 4 min × 2/min | ~12,000 |
| Vote checks / admin | ~2,000 |
| **Total** | **~30,500 of 50,000** |

Writes: 2 per vote + 2 per admin save, well under 20,000.

### Hosting and setup

- **Firebase setup.** The organiser does this with step-by-step guidance:
  1. Create the project.
  2. Enable Firestore (production mode, region `asia-south1`).
  3. Enable Auth providers: Anonymous + Email/Password.
  4. Create their admin user, then add `admins/{uid}` with role `super`.
  5. Paste the web config into `CFG.firebase` in `index.html`.
  6. Paste or deploy the rules.
  7. Add each hosting domain under Auth → Authorized domains.
- **Images.** `emblem-v3.png`, `pot-harvest.png` and `logo-2k27b.png` (~6 MB) are converted to WebP at visually identical quality. PNG stays as a fallback where CSS needs it.
- **GitHub Pages.** The repo belongs to `surajvenkateshan15`, and the organiser has push access but not admin. Either the owner enables Pages, or the organiser forks the repo to their own account. This is decided at the hosting step and doesn't block the build.

### Testing

- Rules unit tests in the emulator.
- Browser checks against the emulator:
  - The leaderboard updates across two tabs.
  - A vote counts once, and a second vote is refused.
  - A non-admin can't save.
  - The page still renders with the Firebase script blocked.
  - The page still renders offline from cache.

## Build order

1. **Leaderboard + admin.** Needed for 21 Dec.
2. **Hype counter.**
3. **Form links + removing the prototype form.**
4. **Image compression + hosting.**
