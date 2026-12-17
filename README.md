# Touchscreen Calendar Kiosk

A 24/7 Google Calendar kiosk application designed for Raspberry Pi with a touchscreen display. Optimized for fullscreen kiosk mode on a 21.5-inch touchscreen.

## Features

- **Google Calendar Sync** — Real-time integration with the Google Calendar API
- **Sign in on the kiosk** — Connect your own Google account from the touchscreen; the tokens are stored only on the device (a service-account key file remains an option for self-hosters)
- **Touch-Optimized UI** — Day, week, and month views with touch-friendly navigation
- **Multi-Calendar Support** — Toggle individual calendars on or off
- **Power-Saving Mode** — Auto-dims after 5 minutes of inactivity, wakes on any touch
- **Auto-Updates** — Daily check for new GitHub releases with one-tap install
- **Safe Rollback** — Automatic backup before every update with manual rollback option
- **Brightness Control** — Dim the screen from 30–100 % in the settings menu (set the monitor's own brightness for the daytime maximum — see [INSTALLATION.md](INSTALLATION.md#set-the-monitors-own-brightness-now))
- **What to Wear** — A kid-friendly section that reads the weather forecast for the school day and suggests what to wear in the morning, what changes in the afternoon, and what to pack. Off by default: turn it on in Settings → Widgets. It needs a weather location (Settings → System → Weather) or a US zip code in its own settings
- **Themes** — Built-in Default, Deep Space, Winter Holiday and Spooky looks, switchable from the settings menu; the Default manifest is written to be copied as the starting point for new themes
- **Send feedback** — Settings → Send feedback: tell us what's great, what's broken, or an idea. You see exactly what will be sent before you tap Send, and you get a ticket code back (see [Feedback and privacy](#feedback-and-privacy))

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite, Tailwind CSS, Radix UI / shadcn
- **Backend**: Node.js + Express + TypeScript
- **Database**: SQLite (`calendar.db`, on the device)
- **Auth**: Google sign-in on the kiosk (OAuth 2.0 + PKCE, tokens stored on the device), or a Google service account (JSON key file)

## Quick Start

1. **Clone the repository**
   ```bash
   git clone https://github.com/YOUR_USERNAME/YOUR_REPO.git
   cd YOUR_REPO
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Connect Google**

   Self-hosting needs your own Google sign-in client first: create a free "Desktop app" OAuth client in Google Cloud and save its downloaded JSON as `data/google-oauth-client.json` (it is never in this repository; INSTALLATION.md step 7.1). Then start the app (step 4) and tap **Connect Google** in the dialog that opens: sign in with the Google account whose calendars you want and choose which to show. The tokens are kept in `data/google-oauth.json` on the device. Sign-in must be started from the browser on the same machine as the server (it uses a loopback redirect to `127.0.0.1:5000`). See **[INSTALLATION.md](INSTALLATION.md)** step 7.

   **Advanced: service account.** To use a key file instead, copy `.env.example` to `.env`, drop the key at `./service-account.json` (or set `GOOGLE_SERVICE_ACCOUNT_KEY_FILE` to its path), and share each calendar with the service account's `client_email`. The in-app guide at `http://localhost:5000/setup` and INSTALLATION.md Appendix A have the full steps.

4. **Run in development mode**
   ```bash
   npm run dev
   ```

5. **Or build and run in production mode** (recommended for Raspberry Pi)
   ```bash
   rm -rf dist
   npm run build
   npm start
   ```

   Open `http://localhost:5000` in your browser.

## Full Setup Guide

For a complete, step-by-step Raspberry Pi + touchscreen install, see **[INSTALLATION.md](INSTALLATION.md)**. It covers everything from flashing the SD card to configuring kiosk auto-start.

The same guide is also available in-app at the `/setup` route once the server is running. Both cover:

- Flashing Raspberry Pi OS and first-boot config
- Connecting and calibrating the touchscreen
- Installing Node.js and dependencies
- Transferring the app to the Pi (USB, direct download, git clone, or SCP)
- Connecting your Google account on the kiosk (or, for self-hosters, a Google service account)
- Setting up Firefox kiosk mode with auto-start on boot (the in-app `/setup` page still shows the older Chromium steps; follow `INSTALLATION.md` for this part)
- Updating to new versions and rolling back
- Common troubleshooting

## Updating

The app checks for new GitHub releases daily at 8 AM and shows a one-tap update notification. You can also check manually from **Settings → Check for Updates**.

For manual updates via terminal:
```bash
cd ~/calendar-app
git pull origin main
npm install
rm -rf dist
npm run build
npm start
```

Your `.env` file, `service-account.json`, and calendar data are preserved across updates.

## Widgets

Rootboard supports community widgets. Drop a folder into `widgets/` and it appears in **Settings → Community Widgets** — no rebuild required.

- **The contract:** [docs/plans/widget-system/CONTRACT.md](docs/plans/widget-system/CONTRACT.md) — manifest schema, lifecycle, and host services.
- **Start building:** [rootboard-widget-template](https://github.com/SchrodingerEQ/rootboard-widget-template) — a working hello-world widget and a [30-minute tutorial](https://github.com/SchrodingerEQ/rootboard-widget-template/blob/main/TUTORIAL.md) that takes you from an empty folder to a mounted widget. Want to share what you build? See the template's [CONTRIBUTING.md](https://github.com/SchrodingerEQ/rootboard-widget-template/blob/main/CONTRIBUTING.md).
- **Reference widget:** [rootboard-widget-grocery-list](https://github.com/SchrodingerEQ/rootboard-widget-grocery-list) — a real, family-useful widget built entirely on the public contract, nothing internal.
- **Browse community widgets:** [awesome-rootboard](https://github.com/SchrodingerEQ/awesome-rootboard).

Trust model, plainly: there is no sandbox — a widget runs with the same access as the app itself, so only install widgets you trust ([CONTRACT §7](docs/plans/widget-system/CONTRACT.md#7-trust-model-v1--stated-plainly)).

## Before Your First Push to a Public GitHub Repo

If you are forking or republishing this project, complete these one-time security steps **before** running `git push`:

1. **Protect your service-account key.** The `service-account.json` key file is gitignored, but if it ever appeared in screenshots or was accidentally committed, treat it as compromised. In Google Cloud Console → IAM & Admin → Service Accounts, open the account, go to the **Keys** tab, and delete the exposed key. Then create a new JSON key and replace the file on your Pi.

2. **Untrack any debugging artifacts.** The `attached_assets/` folder contains personal screenshots (terminal captures, hostnames, IP addresses) that were used during development. The `.gitignore` excludes the entire folder **with one intentional exception** — `attached_assets/image_1753142842256.png`, which was the app's default logo until 2026-12-17. The app no longer imports it (its logo is now `client/src/assets/rootboard-logo.png`); the file stays tracked for now.

   If your local checkout has other files in `attached_assets/` that were tracked before `.gitignore` was tightened, remove them from the git index (the .gitignore alone does NOT untrack already-tracked files):
   ```bash
   git rm -r --cached attached_assets/
   git add attached_assets/image_1753142842256.png   # re-add the one whitelisted picture
   git status                                         # verify only that picture is staged from that folder
   ```

3. **Verify nothing sensitive is staged for commit.** Run these two checks:
   ```bash
   # Check 1: no env files, service-account keys, or databases are tracked
   git ls-files | grep -E '(^|/)(\.env|service-account\.json|.*\.db)$'

   # Check 2: only the one whitelisted picture from attached_assets is tracked (should print exactly one filename)
   git ls-files attached_assets/
   ```
   Check 1 should print nothing. Check 2 should print only `attached_assets/image_1753142842256.png`.

4. **After pushing, on your Pi, point the auto-updater at YOUR repo** by setting these in `.env`:
   ```
   GITHUB_REPO_OWNER=your-github-username
   GITHUB_REPO_NAME=your-repo-name
   ```

## Feedback and privacy

Feedback you choose to send goes to the Crucible feedback service. It contains what the review screen shows and nothing else.

That is: the kind you picked (great, broken or idea), your message, the email address only if you typed one, the app version, the browser's system and language, the time on the kiosk, and which widgets and theme are on. No account, calendar content, location, or device identifier is included. Nothing is sent until you tap **Send**; with no connection the draft stays on the kiosk until you tap Send again, and it is never sent in the background. The address of the service is in `shared/feedback-endpoint.ts`; no key or token goes with it.

## License

This project is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0). You are free to use, modify, and redistribute it, including for network/hosted use, provided derivative works are shared under the same license.

Rootboard™ is a trademark of Crucible Creations LLC — see [TRADEMARKS.md](TRADEMARKS.md). The license covers the code; the name is not included.
