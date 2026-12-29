# Green Room Studio

The practice app for singers in The Green Room Frequency. The whole app is the `app` folder: plain web files, no server, no accounts, nothing to pay for.

## Put it online

**Pick the web address once and keep it.** Phones store takes by web address. If the address changes later, singers open an empty app and their old takes stay behind at the old one. Set up a custom domain before you share the link, not after.

### GitHub Pages (recommended)
1. Make a GitHub repository and add everything in this folder to it. On a free GitHub plan the repository has to be public. That shows the app's code, never anyone's takes.
2. In the repository, go to Settings, then Pages. Under Source, choose **GitHub Actions**.
3. Go to the Actions tab, open "Publish the app" and choose Run workflow. The link shows up there about a minute later.

After that, any change you make on GitHub goes live by itself.

### Netlify or Cloudflare Pages
Sign in to a free account and drag in the `app` folder. If you change anything, run `node tools/stamp.mjs` before uploading again, or phones won't notice the update.

## The guidebook
The Guide tab shows the guidebook as pages singers swipe through sideways, like a book, with a button to open the whole PDF. The pages and the PDF are in `app/guidebook` and are saved on each phone, so they work offline.

To swap in a new version, run `sh tools/guidebook.sh path/to/guidebook.pdf`, then set `GUIDEBOOK_PAGES` in `app/js/config.js` to the page count it prints. The title is in the same file. Keep the PDF under about 10 MB.

Anyone with the app's link can open the guidebook. There are no logins.

## Tell your singers
- Tapping the link in Telegram may open it inside Telegram. Open it in **Safari** (iPhone) or **Chrome** (Android) instead.
- On iPhone, add it to the home screen **before** recording. The home screen app doesn't share takes with Safari.
- Run **Fix recording delay** once with the headphones they'll use.
- Save takes to their phone or Drive every week.

## Check on real phones before the first class
Do this on one iPhone and one Android.

- [ ] Add it to the home screen and open it from there
- [ ] Load a karaoke track, run Fix recording delay, record, and hear the vocal on the beat
- [ ] On iPhone, playback works with the ring switch on silent
- [ ] Lock the phone while recording. What was sung so far is kept
- [ ] Tap and drag on a track to pick a spot, then record from there
- [ ] Trim to one part of the song and save it
- [ ] Save a full-length take and play it from the Playlist
- [ ] Save to phone, Save to Drive and Share to Telegram, with a post written first
- [ ] Put a photo on the cover and check it shows on a shared take
- [ ] Turn on airplane mode and open the app
- [ ] Publish a small change, reopen the app, tap "New version, tap to refresh". Takes and notes are still there

## For whoever works on the code

| File | What it does |
| --- | --- |
| `app/js/main.js` | Screens and taps |
| `app/js/book.js` | The guidebook pages in the Guide tab |
| `app/js/audio.js` | Playback, effects, recording, delay correction, mixing |
| `app/js/mp3-worker.js` | Makes the MP3 in the background |
| `app/js/share.js` | Covers, MP3 tags, zip, share sheet |
| `app/js/sparkle.js` | Twinkles, glitter and the lipstick notes on the mirror |
| `app/js/store.js` | State, streaks, notes, songs |
| `app/js/db.js` | Storage and migrations. **Read the rules at the top first** |
| `app/sw.js` | Offline and updates |

- Try it: `node tools/serve.mjs`, then open http://localhost:8080
- Test it: `node tests/e2e.mjs`, `node tests/level.mjs` for recording volume and `node tests/update.mjs` for the update notice (needs Playwright, ffmpeg and Python)
- **Changing stored data:** add a migration to the end of the list in `db.js`. Never rename or remove a database, store or key, and never edit a migration that has shipped.

**How vocals line up:** a short beep the singer never hears is mixed into each recording at a known moment. Finding it afterward shows exactly when the recording began. The phone's own delay is then taken off: measured by Fix recording delay, or estimated if they haven't run it.

Fonts are Sora, DM Sans and Caveat Brush, which is the lipstick on the mirror (Open Font License). MP3s are made with lamejs, based on LAME (LGPL, https://lame.sourceforge.net), kept as its own file in `app/vendor`.
