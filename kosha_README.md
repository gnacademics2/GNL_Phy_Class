# Kosha — Teaching Repository
### A unit-wise, offline-first hub for your notes, slides, question banks, assignments, links and quizzes — installable on desktop and Android.

---

## 1. What it does

- **Subjects → Units → Resources.** Create a subject (e.g. "Thermodynamics"), break it into units/chapters, and file everything under each unit in labelled categories: Notes (PDF), Slides (PPT), Question Bank, Assignment, YouTube Link, Simulation Link, Other.
- **Quizzes.** Build multiple-choice quizzes per unit with an explanation shown after each answer — play them live in class, projector-friendly.
- **Present Mode.** One tap turns a unit into a fullscreen, distraction-free tile view for classroom projection — tap any tile to open the PDF/slide/video/simulation or launch a quiz.
- **Everything stored on the device** (IndexedDB) — works fully offline once loaded, no server, no account, no internet dependency during class.
- **Full backup/restore.** Settings → Export Full Backup bundles every subject, unit, resource (including uploaded files) and quiz into one `.kosha.zip` — this is how you move your library from desktop to phone or keep a safety copy.
- **Installable** on Windows/Mac/Linux (via Chrome/Edge "Install app") and Android (via Chrome "Add to Home screen") — opens like a native app, its own window/icon, no browser bar.

## 2. Hosting it (required once, for both desktop and Android install)

A PWA needs to be served over **https** (or localhost) to be installable — you can't just open the HTML file directly for the install prompt to appear, though it will still work by double-click for basic browsing.

**Easiest option — GitHub Pages (free, matches your existing workflow):**
1. Create a new GitHub repo, e.g. `kosha`.
2. Upload all files from the `kosha` folder (keep the `icons/` folder as-is).
3. Settings → Pages → Deploy from branch → `main` / root.
4. Your app will be live at `https://<your-username>.github.io/kosha/`.

## 3. Installing

**On desktop (Chrome/Edge):**
- Visit your hosted URL. Click the install icon (⊕) in the address bar, or use the in-app "Install Kosha" banner that appears at the bottom.

**On Android (Chrome):**
- Visit the URL. Tap the in-app install banner, or Chrome menu (⋮) → "Add to Home screen" / "Install app".
- It will appear as a normal app icon and launch full-screen.

## 4. Keeping desktop and phone in sync

Kosha doesn't sync automatically between devices (there's no server/account by design — your data stays local and private). To move your library:
1. On the source device: **Settings & Backup → Export Full Backup** → downloads a `.kosha.zip`.
2. Send that file to the other device (Google Drive, email, USB, WhatsApp to yourself, etc.).
3. On the target device: **Settings & Backup → Restore Backup** → pick the file.

Do this at the end of a session where you added a lot of content, so both devices stay current.

## 5. Updating the app later

If you (or I) change the code, just re-upload the files to the same GitHub Pages repo. The service worker automatically fetches the new version in the background — reopen the app once or twice and it'll be current. Your data is untouched by updates since it lives in the browser's IndexedDB, separate from the app files.

## 6. File structure

```
kosha/
├── index.html        — app shell
├── styles.css         — design (chalkboard nav + paper cards)
├── app.js             — all logic (rendering, quiz, present mode, backup)
├── db.js              — local storage layer (IndexedDB)
├── sw.js               — offline caching / installability
├── manifest.json      — install metadata
└── icons/             — app icons
```

---

**Want next:** I can pre-load your existing Heat & Thermodynamics answer key, Nuclear & Particle Physics notes, and STR study material into this as sample content, or add a "print unit contents list" export for your records. Just say the word.
