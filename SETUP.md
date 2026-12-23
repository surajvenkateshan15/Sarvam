# SARVAM 2027 — switching on live results (Firebase)

All of this is on the **free Spark plan**. Never click "Upgrade" or add a billing account. On Spark, the worst case is that live updates pause until 1:30 PM IST; nothing gets charged.

Time needed: about 15 minutes. Use a **Google account** you'll keep (an Outlook address won't work for creating the project).

## 1. Create the project
1. Go to <https://console.firebase.google.com> → **Create a project**.
2. Name it `sarvam-2027`. Turn **off** Google Analytics (not needed), then click **Create**.

## 2. Database
1. Left menu → **Build → Firestore Database → Create database**.
2. Location: **asia-south1 (Mumbai)**. This can't be changed later.
3. Choose **Start in production mode** → **Create**.
4. Open the **Rules** tab. Delete what's there, paste the whole content of [`firestore.rules`](firestore.rules), then click **Publish**.

## 3. Sign-in
1. **Build → Authentication → Get started**.
2. **Sign-in method** tab: enable **Email/Password** (only the first switch, not "Email link"). Then enable **Anonymous** (used for hype votes).
3. **Users** tab → **Add user**: enter your email and a strong password. Click the new row and copy the **User UID**.

## 4. Make yourself the organiser
1. **Firestore Database → Data → Start collection**. Collection ID: `admins`.
2. Document ID: paste **your User UID**.
3. Add two fields, both of type *string*:
   - `name` = your name, as it should appear in the change log
   - `role` = `super`
4. Click **Save**.

## 5. Connect the website
1. Click the ⚙️ next to *Project Overview* → **Project settings** → *Your apps* → the **`</>`** (Web) icon.
2. Nickname: `sarvam-web`. Leave Hosting unticked. Click **Register app**.
3. Copy the `firebaseConfig = { ... }` object. In `index.html`, find `firebase: null,` near the top of the script and replace it with:
   ```js
   firebase: { apiKey: "…", authDomain: "…", projectId: "…", storageBucket: "…", messagingSenderId: "…", appId: "…" },
   ```
   These values are public by design. The security comes from the rules in step 2.

## 6. Allow your web address
**Authentication → Settings → Authorized domains → Add domain**. Add the address the college gives you (`intranet.ch.amrita.edu`, without `https://` or `/sarvam27`). If you test on another address first, add that too. Without this, admin sign-in and hype votes fail on that address.

## 7. Check it works
1. Open the site with `#admin` at the end, for example `https://…/#admin`, and sign in. The panel creates the live document automatically on your first sign-in.
2. On the **Scores** tab, enter a test score and **Save & publish**. Open the site on your phone: the leaderboard should change within a second or two.
3. Set the test scores back to blank and save again. (All-zero means "no results".)
4. Vote once in the hype section and check the counter goes up.

## 8. Hand the site to the college server
Do steps 1–6 first, so the copy you hand over already has live results switched on.

The site lives at **https://intranet.ch.amrita.edu/sarvam27/**. The SSH user's home folder on the server is that web folder.

1. On this computer, in the project folder, build the `site` folder (only the 7 files the website needs, about 1.1 MB):
   ```
   node scripts/build-site.mjs https://intranet.ch.amrita.edu/sarvam27
   ```
2. Upload it, then put it live (replace `USER@SERVER` with the SSH login IT gave you):
   ```
   scp -r site USER@SERVER:
   ssh USER@SERVER "cp -r site/. . && chmod -R u=rwX,go=rX index.html assets js site"
   ```
   The `chmod` matters: uploads from Windows arrive as private folders, and without it every image and script fails with "403 Forbidden".
   Don't `git clone` into the web folder: it publishes the whole project, and the page wouldn't be at the top.
3. What the server needs (for IT):
   - It is a **static site**: no PHP, database or server software needed. Any web server works.
   - Please serve it over **HTTPS**.
   - The server must send `.webp` images and `.js` files with their proper types (`image/webp`, `text/javascript`). Some older servers don't know `.webp`.
   - `index.html` should not be cached for long (it changes when we update dates or events). Images can be cached.
   - The site loads fonts and scripts from `fonts.googleapis.com`, `fonts.gstatic.com`, `cdn.jsdelivr.net`, `unpkg.com` and `www.gstatic.com`, and talks to `firestore.googleapis.com`, `identitytoolkit.googleapis.com` and `securetoken.googleapis.com`. If the campus network or a security policy blocks outside sites, these must be allowed, or live results and voting won't work on campus Wi-Fi.
4. Once it's live, open `https://<address>/assets/emblem-v4.webp` directly: you should see the emblem. Then add the address under **Authorized domains** (step 6) if you haven't, then repeat the checks in step 7 on the real address, on a phone using campus Wi-Fi **and** on mobile data.

**Updating later:** change `index.html` here, then repeat steps 1 and 2. Scores, announcements, trophies and dates never need an upload: change them in `#admin`.

---

## Adding a coordinator
1. Firebase console → **Authentication → Users → Add user** with their email and a password. Copy their **User UID**.
2. On the site, go to `#admin` → **Admins & hype** → paste the UID, add a name, choose **Coordinator** → **Add admin**.

Coordinators can enter scores, announcements, trophies and dates. Only an Organiser can add or remove admins or correct the hype count. Every change is recorded in the **Change log**, and the log can't be edited or deleted.

To remove someone, use **Remove** in the same tab. If you also want to block the login itself, disable the user in Authentication.

## How the free limits are used
- **Leaderboard:** live. Each open page listens to one document.
- **Hype count:** refreshes instead of updating live, so that thousands of votes don't use up the 50,000 free reads a day. It refreshes every 30 seconds for the first 5 minutes someone is on the page, then every 2 minutes.
- **Checking usage:** Firestore → **Usage** tab. If a limit is ever hit, the site keeps showing the last results with a notice, and updates resume at 1:30 PM IST.

## Before you announce hype voting (important on campus Wi-Fi)
Firebase allows at most **100 new voters per hour from one internet address**. On campus Wi-Fi, hundreds of students may share one address, so the 101st voter in an hour would see "try again in a few minutes". Students on mobile data aren't affected.

What to do:
1. Open **Authentication**.
2. Find the **sign-up quota** setting (on the *Settings* or *Sign-in method* tab) and schedule a temporary increase covering your voting days.
3. The increase is temporary, so set it again before the next voting push.

## Known limits
- **Hype votes are one per device (browser), not one per person.** A student with two phones, or incognito, can vote twice. True one-per-student needs Amrita Microsoft sign-in, which needs Amrita IT to approve an app registration. That can be added later.
- **Announcements are a single list.** If two admins publish an announcement in the very same second, one of them may need re-adding. Scores don't have this problem: each event saves separately.

## For developers
- `npm install`, then:
  - `npm test` runs the security-rule tests (18). Needs Java 25 or newer.
  - `npm run emu` starts local Firestore and Auth emulators.
  - `node scripts/seed-emulator.mjs` creates test admins in the emulator only.
- Then serve the folder and open `http://localhost:5500/?emu` (`#admin` for the panel).
- `npm run build -- <address>` writes the upload folder `site/` (see step 8). It checks that every file the page uses is included.
- After changing `firestore.rules`, run the tests, then paste the file into the console again (or run `npm run deploy:rules` after `npx firebase login`).
