# Raspberry Pi Installation Guide

A complete, step-by-step guide for setting up Rootboard on a Raspberry Pi with a touchscreen, intended to run 24/7 in kiosk mode.

> **Tip:** The app also ships an in-browser version of this guide at `/setup` once it's running. Open `http://localhost:5000/setup` from the Pi.

---

## Table of Contents

1. [What you need](#1-what-you-need)
2. [Flash and boot the Pi](#2-flash-and-boot-the-pi)
3. [First-boot configuration](#3-first-boot-configuration)
4. [Connect and calibrate the touchscreen](#4-connect-and-calibrate-the-touchscreen)
5. [Install Node.js and system dependencies](#5-install-nodejs-and-system-dependencies)
6. [Get the calendar app onto the Pi](#6-get-the-calendar-app-onto-the-pi)
7. [Connect your Google account (on the kiosk)](#7-connect-your-google-account-on-the-kiosk)
8. [Configure the `.env` file](#8-configure-the-env-file)
9. [Build and first run](#9-build-and-first-run)
10. [Set up auto-start kiosk mode](#10-set-up-auto-start-kiosk-mode)
11. [Make the app survive crashes and updates](#11-make-the-app-survive-crashes-and-updates)
12. [Wi-Fi reliability on a headless Pi](#12-wi-fi-reliability-on-a-headless-pi)
13. [Updating the app](#13-updating-the-app)
14. [Troubleshooting](#14-troubleshooting)
15. [Use the API from a laptop on your network (pairing)](#15-use-the-api-from-a-laptop-on-your-network-pairing)

Appendix A. [Advanced: Google service account](#appendix-a--advanced-google-service-account)

Building a unit for another household? After step 12, see [Seal it and check it](#building-a-unit-for-someone-else-seal-it-and-check-it).

---

## 1. What you need

### Hardware

| Item | Recommended | Notes |
|------|-------------|-------|
| Raspberry Pi | Pi 4 (4 GB) or Pi 5 | A Pi 3B+ works but feels sluggish during sync. |
| microSD card | 32 GB+ Class 10 / A1 | A2-rated cards extend life on a 24/7 device. |
| Power supply | Official 5V/3A (Pi 4) or 5V/5A (Pi 5) USB-C | Underpowered supplies cause random reboots. |
| Touchscreen | 21.5" HDMI touchscreen (any USB-HID touch model) | The UI is tuned for ~1920×1080 at 21.5". Smaller screens still work. |
| HDMI cable | Standard HDMI or micro-HDMI (Pi 4/5) | Use the cable shipped with the touchscreen if provided. |
| USB cable | USB-A to USB-B (or USB-C) for touch | The touch panel sends events as a USB HID device. |
| Network | Wi-Fi or Ethernet | Required for Google sync and auto-updates. |
| Optional | Wired keyboard + mouse | Only needed during setup; can be removed afterward. |

### Accounts and credentials

- A Google account that owns the calendars you want to display.
- A Google account to sign in with on the kiosk (step 7). Self-hosters also create a free Google Cloud "Desktop app" sign-in client (step 7.1), or use a service account instead ([Appendix A](#appendix-a--advanced-google-service-account)).

---

## 2. Flash and boot the Pi

1. On a regular computer, install **Raspberry Pi Imager** from <https://www.raspberrypi.com/software/>.
2. Insert your microSD card.
3. In Imager:
   - **Device** → your Pi model.
   - **Operating System** → *Raspberry Pi OS (64-bit)*. The full version with desktop is required (not Lite): the kiosk is a browser on the desktop.
   - **Storage** → your microSD card.
4. Click the gear icon (or **EDIT SETTINGS**) and pre-configure:
   - **Hostname:** `calendar-pi` (or anything memorable).
   - **Username/password:** `pi` / a strong password. (The instructions below assume the username `pi`. If you pick something else, replace `/home/pi` with `/home/yourname` everywhere.)
   - **Wi-Fi:** SSID + password. *Optional* — Rootboard's first-run wizard ([step 9](#first-boot-the-setup-wizard)) can join Wi-Fi from the touchscreen. You still need a connection for the terminal steps below (apt, npm), so prefill it here or plug in Ethernet. **Building a unit for someone else? Use Ethernet and leave Wi-Fi empty:** a network joined during the build stays saved on the card, password included, and goes with it.
   - **Locale:** your keyboard layout, and optionally your timezone (the wizard asks for the time zone too).
     > **US users:** Raspberry Pi OS defaults to the UK locale (`en_GB`), which makes the browser's date fields display **day-first** (`02/07/2026` for July 2). If your dates look "wrong" in the event form, that's why. Set the locale here in Imager, or fix it later with `sudo raspi-config nonint do_change_locale en_US.UTF-8` and reboot.
   - **Enable SSH** (optional but recommended — makes remote setup much easier).
5. Click **Write**, wait for it to finish, then move the card to the Pi. (Current images apply these settings at first boot with cloud-init: Imager leaves a `user-data` file on the card's boot partition. The first boot needs a minute or two longer for it.)
6. Plug in HDMI, USB touch, power, and let it boot. First boot takes 1–2 minutes.

---

## 3. First-boot configuration

Once you see the desktop:

1. Make sure the Pi is online (Wi-Fi from Imager, the desktop's network menu, or Ethernet) — the next steps download packages.
2. Open **Terminal** and run a full update — this is the single most important step for a 24/7 device:
   ```bash
   sudo apt update
   sudo apt full-upgrade -y
   sudo reboot
   ```
3. After reboot, find your Pi's IP address (you'll need it to SSH in or copy files to the Pi):
   ```bash
   hostname -I
   ```
   Note the first address (e.g. `192.168.1.42`).

### Turn the Wi-Fi radio on (when you set no Wi-Fi in Imager)

A card flashed with no Wi-Fi network starts with its Wi-Fi radio switched off in NetworkManager, even when nothing is blocked: `nmcli radio wifi` says `disabled`. Rootboard's setup wizard then cannot look for networks, and says so ("Wi-Fi is switched off on this Rootboard"). Setting the Wi-Fi country turns it on, and it stays on across reboots (use your own two-letter country code):

```bash
sudo raspi-config nonint do_wifi_country US
nmcli radio wifi    # should print: enabled
```

### Recommended power-management tweaks

For a wall-mounted kiosk you want the screen to stay awake forever and Wi-Fi power-saving disabled.

```bash
# Disable Wi-Fi power saving (prevents intermittent disconnects after hours of idle)
sudo iw dev wlan0 set power_save off

# Make it permanent
echo -e "[connection]\nwifi.powersave = 2" | sudo tee /etc/NetworkManager/conf.d/wifi-powersave-off.conf
sudo systemctl restart NetworkManager
```

If the kiosk will sit on a mesh or multi-access-point network, also work through [Wi-Fi reliability on a headless Pi](#12-wi-fi-reliability-on-a-headless-pi) once the app is running.

---

## 4. Connect and calibrate the touchscreen

Most modern HDMI + USB touchscreens are plug-and-play on Raspberry Pi OS — touch should work the moment the desktop appears.

### Verify touch is detected
```bash
grep -A1 'I: Bus=0003' /proc/bus/input/devices | grep Name
```
You should see an entry like `N: Name="ILITEK ILITEK-TP"`. If your touch device is missing, check the USB cable and try a different port (use the Pi's USB-2 ports, not USB-3, for older touch panels).

### If touch is offset

On the Pi's Wayland desktop (labwc), touch is bound to one output. If you have multiple displays or rotation, edit `~/.config/labwc/rc.xml` (or `wayfire.ini` depending on your compositor) to map the touch device to the correct output. For most single-screen setups this is unnecessary.

### Touch mouse emulation (recommended: off)

By default the labwc compositor converts touch into **emulated mouse** events, so the browser receives a mouse, not a finger. Rootboard is built for real touch, and the reference kiosk runs with emulation off. On the December 2026 image Rootboard's on-screen keyboard also opened with the default left on; drag gestures and the brightness slider have not been compared, so turn it off if either misbehaves.

The first time a touchscreen is plugged in, Raspberry Pi OS writes `~/.config/labwc/rc.xml` itself, with a line for it. (Before that the file does not exist; only `/etc/xdg/labwc/rc.xml` does.)

1. Look at the line it wrote:
   ```bash
   grep -n '<touch' ~/.config/labwc/rc.xml
   ```
   You'll see something like `<touch deviceName="ILITEK ILITEK-TP (USB 3-2)" mapToOutput="HDMI-A-1" mouseEmulation="yes"/>`. The device name can carry the USB port in brackets; leave it exactly as written.
2. Back up the file, then change `mouseEmulation="yes"` to `"no"` on that line:
   ```bash
   cp ~/.config/labwc/rc.xml ~/.config/labwc/rc.xml.bak
   nano ~/.config/labwc/rc.xml
   ```
3. Apply it without rebooting:
   ```bash
   kill -HUP "$(pgrep -x labwc)"
   ```
4. Check: tap and drag still work. To undo, restore `rc.xml.bak` and run step 3 again.

### Browser zoom and cache (Firefox)

Rootboard's layout is sized to the screen, so any zoom leaves it panning instead of fitting. The app itself blocks pinch and double-tap zoom with CSS (`touch-action: pan-x pan-y`), but Firefox can still zoom from a keyboard or a trackpad gesture, so it is pinned off at the browser too. Firefox's disk cache is also capped at 100 MB, which is plenty for one locally served page on an SD card.

Both are set by one file the project ships, `scripts/kiosk/firefox/rootboard.js`, which [step 10](#103-give-firefox-its-kiosk-settings) installs as a system-wide Firefox default. It applies to every profile, including one Firefox has not created yet, so there is no `user.js` to write. The cache cap covers Firefox's page cache only; it does not limit the `remote-settings` data Firefox keeps beside it, so check Settings → System → Diagnostics now and then.

### Set the monitor's own brightness now

Rootboard's Brightness slider can only **dim** the picture (30–100 %); it cannot make the screen brighter than the monitor itself. Rootboard also never uses a page-wide CSS brightness filter — on a Pi that costs roughly 115 ms per frame and makes the whole kiosk sluggish — so there is deliberately no "above 100 %" setting.

Before mounting the screen, use the **monitor's own buttons / on-screen menu** to set its hardware brightness to the brightest level you'll ever want (daytime). Everything dimmer — evenings, night, the idle power-saving dim — is handled by the app.

### Set screen rotation (if needed)
Open **Preferences → Screen Configuration**, right-click the display, and choose your orientation. The change persists across reboots.

### The mouse cursor
With a touchscreen and nothing else plugged in there is normally no cursor to hide. If an arrow does show on your kiosk, unplug any mouse or wireless receiver first. (`unclutter`, which earlier versions of this guide used, is an X11 tool and does nothing on the Pi's Wayland desktop.)

---

## 5. Install Node.js and system dependencies

The app requires **Node.js 24**. Older Node versions are not supported by the ready-made Raspberry Pi builds of the database module (`better-sqlite3`), and the kiosk does not compile it.

```bash
# Install Node 24 from NodeSource (official binaries — much newer than apt's default)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs

# Verify
node -v   # should print v24.x.x
npm -v
```

If the Pi already had Debian's own `nodejs` and `npm` (Debian 13 ships Node 20), this replaces them: apt upgrades `nodejs` to 24 and removes Debian's `npm` along with about 120 of its helper packages. That is expected; NodeSource's `nodejs` brings its own `npm`. `sudo apt autoremove` afterwards clears what is left over.

Install git, which step 6 uses, and Firefox, which is the kiosk's browser. A fresh Raspberry Pi OS image (Debian 13) has no browser installed at all:

```bash
sudo apt-get install -y git firefox
```

(Earlier versions of this guide also installed `chromium-browser`, `unclutter` and `xdotool` here. The kiosk runs Firefox, the other two are X11 tools that do nothing on the Pi's Wayland desktop, and on Debian 13 the `chromium-browser` name makes the whole command fail.)

---

## 6. Get the calendar app onto the Pi

Pick **one** of the following methods. Files end up at `/home/pi/calendar-app`.

### Option A — Git clone (recommended)

This makes future manual updates trivial.

```bash
cd /home/pi
git clone --branch <release-tag> --depth 1 https://github.com/SchrodingerEQ/Rootboard.me.git calendar-app
cd calendar-app
npm install
```

`<release-tag>` is the newest release on <https://github.com/SchrodingerEQ/Rootboard.me/releases/latest>, for example `v1.9.0`. Cloning a release, not `main`, gives the Pi the same code the updater would install. (A fork: use your own address, and see step 8.)

`npm install` takes several minutes on a Pi. It ends with a line like "14 vulnerabilities … run `npm audit fix --force`", after some peer-dependency warnings. Both are expected: the findings are tracked in `TASKS.md` and none is on the kiosk's request path. **Do not run `npm audit fix --force`**; it installs breaking versions.

### Option B — USB drive (no command line)

1. On a regular computer, download the project as a zip.
2. Copy the zip to a USB stick → plug it into the Pi.
3. In the Pi's File Manager, copy the zip to `/home/pi`, right-click → **Extract Here**.
4. Rename the extracted folder to `calendar-app`.
5. Open Terminal and run:
   ```bash
   cd /home/pi/calendar-app
   npm install
   ```

### Option C — Direct download on the Pi

Open Firefox on the Pi → download the project zip from your repo → extract it to `/home/pi/calendar-app` → run `npm install` from Terminal.

### Option D — SCP from another computer

```bash
# From your laptop:
scp -r ./calendar-app pi@<PI_IP>:/home/pi/

# Then on the Pi:
cd /home/pi/calendar-app
npm install
```

---

## 7. Connect your Google account (on the kiosk)

Once the app is running (step 9), you connect Google on the touchscreen, the way you add an account to a phone. First the kiosk needs a **Google sign-in client**: a small JSON file, `data/google-oauth-client.json`, that identifies "this Rootboard" to Google. It is never in the repository (decision 0017).

- **A Rootboard unit you received** already has it on the card. Skip to the steps below.
- **Self-hosting:** create your own (about 15 minutes, free) and put it in place. This is the usual setup for open-source Google integrations; the file stays on your kiosk.

### 7.1 Self-hosters: create your Google sign-in client

1. Go to <https://console.cloud.google.com/>, create a project (for example `My Rootboard`) and select it.
2. **Enable the Calendar API:** <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com> → **Enable**.
3. **OAuth consent screen** (APIs & Services → OAuth consent screen): User type **External**. Fill in the app name and your email. Under **Scopes**, add `.../auth/calendar.events` and `.../auth/calendar.readonly`. Under **Test users**, add the Google account(s) that will sign in on the kiosk. Leave it in **Testing**.
4. **Create the client** (APIs & Services → Credentials → **Create credentials → OAuth client ID**): Application type **Desktop app**, any name → **Create** → **Download JSON**.
5. Put that file on the kiosk as `data/google-oauth-client.json`, either way:

   ```bash
   # From the computer you downloaded it on (placeholders: your file, the kiosk's user and address).
   # A new install has no data/ folder until the app first saves something, so make it first:
   ssh <user>@<kiosk-address> mkdir -p <app-folder>/data
   scp ~/Downloads/client_secret_XXXX.json <user>@<kiosk-address>:<app-folder>/data/google-oauth-client.json
   ssh <user>@<kiosk-address> chmod 600 <app-folder>/data/google-oauth-client.json
   ```

   or from a paired laptop ([section 15](#15-use-the-api-from-a-laptop-on-your-network-pairing)) without SSH:

   ```bash
   curl -X PUT -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
        --data @client_secret_XXXX.json http://<kiosk-address>:5000/api/google/client
   # → {"configured":true}
   ```

   The same `curl` works on the kiosk itself with no token (`http://localhost:5000/api/google/client`, the app must be running); it creates `data/` and sets the file's mode for you.

   No restart is needed. Settings → Calendars then shows "Google sign-in client: configured". Treat the file like a password: don't commit it or post it anywhere.

**Testing status:** while your consent screen is in Testing, only the test users you listed can sign in, and a sign-in lasts 7 days before Google asks for it again. An account that is not on the list gets "Access blocked: (your app's name) has not completed the Google verification process" after signing in. That page has no way back; a kiosk set up as in [step 10](#10-set-up-auto-start-kiosk-mode) shows Rootboard again after five minutes, otherwise restart it. Add the account to the test users and try again. Publishing the app to production removes both limits; for a personal kiosk Google may show an "unverified app" screen, which you can click through for your own account.

### 7.2 Sign in on the kiosk

1. At first boot the [setup wizard](#first-boot-the-setup-wizard)'s **Google Calendar** step has the **Connect Google** button (so do the **Google Calendar Not Connected** dialog and Settings → **Calendars**). Tap **Connect Google**.
2. Google's sign-in page opens in the kiosk browser. Choose the Google account whose calendars the kiosk should show and allow access to its calendars and events.
3. Google sends the browser back: to the wizard's Google step, showing the account (tap **Continue** and finish the wizard), or to the dashboard when you signed in from there. A **Choose which calendars to show** list opens on the dashboard. Calendars other people share with that account are in it too, so there is no separate sharing step. Switch off any you don't want and tap **Done**; events appear within one sync.

What happens to the sign-in:

- Google issues the tokens to the kiosk, and they are stored only on it, in `data/google-oauth.json` (readable only by the app's user, kept across updates). The developer holds nothing that can read your calendars.
- The kiosk asks for two permissions: read and change **events**, and read the **list of calendars**. It cannot create or delete calendars.
- **Sign out** (Settings → Calendars) removes the kiosk's access at Google, deletes the token file and deletes the kiosk's copy of the events. Your Google account and calendars are not changed. You can also remove the kiosk from your Google account's security page; the kiosk then shows the Connect screen with the reason and keeps the last events on screen until you connect again.
- Rootboard's on-screen keyboard does not appear on Google's own pages. If Google asks you to type an address or password, plug in a USB keyboard for that step.
- **Google's warning is expected for now.** Google has not yet verified the sign-in app that a Rootboard unit you received uses. Until it has, its sign-in shows a page headed **Google hasn't verified this app**. It says the app is asking for sensitive information in your Google Account and that you shouldn't use it until the developer has verified it with Google. This is normal during the beta: it is Google saying it has not reviewed the app yet, and it is about this Rootboard asking to read your calendars, which is what you are setting up. A red box on the page says to continue only if you understand the risks and trust the developer; whether to go on is yours to decide. To go on, tap the text link **Go to Rootboard (unsafe)** in that box (if you see no red box, tap **Advanced** first). The link is small for a finger and can take more than one try. **Back to safety**, the large blue button, leaves the sign-in and opens a Google help page, and a kiosk has no address bar to come back with. A kiosk set up as in [step 10](#10-set-up-auto-start-kiosk-mode) should show Rootboard again five minutes after the sign-in began; if it does not, restart it. The warning goes away once Google's verification is complete.
- **A unit you received needs no list of accounts.** The sign-in app it uses was published on 2026-12-16. By Google's rules for a published app, a Google account does not have to be put on a list first, and the 7-day limit Google puts on a sign-in while an app is in Testing no longer applies. A work or school account may still be refused if its administrator blocks apps Google has not verified. A kiosk that was signed in before that date should sign out and sign in again once, because the earlier sign-in may keep the 7-day limit. If you made your own client in 7.1 and left it in Testing, the limits described there apply to yours.
- **No sign-in client?** The Connect Google tab says "This Rootboard has no Google sign-in client configured" and points here; use 7.1, or the service account ([Appendix A](#appendix-a--advanced-google-service-account)).

Prefer a key file and no sign-in on the screen (for example on a self-hosted unit)? Use a service account instead: [Appendix A](#appendix-a--advanced-google-service-account). If both are present, the Google sign-in is used and a log line says so.

---

## 8. Configure the `.env` file

```bash
cd /home/pi/calendar-app
cp .env.example .env
nano .env
```

Signing in with Google on the kiosk (step 7) needs nothing here: you can leave the file as copied and skip the editor. Only with a service account ([Appendix A](#appendix-a--advanced-google-service-account)) do you tell the app where its JSON key is (this is also the default):

```bash
GOOGLE_SERVICE_ACCOUNT_KEY_FILE=./service-account.json
```

**Optional keys** — point the auto-updater at your fork:

```bash
GITHUB_REPO_OWNER=your-github-username
GITHUB_REPO_NAME=your-repo-name
```

Or start the kiosk on the beta update channel (see [step 13](#stable-or-beta); the choice in Settings wins once made):

```bash
UPDATE_CHANNEL=beta
```

Save with `Ctrl+O`, `Enter`, then `Ctrl+X`.

> **Weather and time zone are not set here.** The first-run wizard asks for both on the touchscreen ([step 9](#first-boot-the-setup-wizard)); later, use **Settings → System**. The older `WEATHER_*` keys in `.env.example` still work as a fallback but are no longer needed on a kiosk.

> **Database:** nothing to set. The app stores its data in SQLite (`calendar.db` in the project folder).

> **`NODE_ENV=production`:** `npm start` and `scripts/start.sh` set it themselves. The line in `.env` only matters if you start `node dist/index.js` by hand; without it Express starts the Vite dev server and fails with "Failed to load url /src/main.tsx".

> **No session secret needed.** Neither the Google sign-in nor a service account uses browser sessions, so `SESSION_SECRET` is irrelevant on a self-hosted Pi.

---

## 9. Build and first run

```bash
cd /home/pi/calendar-app
rm -rf dist          # always delete the old build before building
npm run build
npm start
```

You should see something like:
```
serving on port 5000
```

On the Pi's desktop, open Firefox and go to <http://localhost:5000>:
1. The [setup wizard](#first-boot-the-setup-wizard) opens first. Work through it (or skip what you've already done here); after **Done** the calendar loads and immediately starts its first sync of the account's calendars (or, with a service account, the calendars you shared with it).
2. If you instead see a "Service account key file could not be loaded" message, jump to [Troubleshooting](#14-troubleshooting) — usually the file isn't at the path in `GOOGLE_SERVICE_ACCOUNT_KEY_FILE`.
3. If the calendars look empty but no error appears: signed in with Google, check Settings → Calendars that they are switched on; with a service account, you probably haven't shared them with its `client_email` yet — revisit [A.6](#a6--share-each-calendar-with-the-service-account).

If everything looks right, stop the server with `Ctrl+C` — we're about to make it auto-start.

> **Building a unit for someone else?** Do not open the browser and do not work through the wizard: finishing it here means the owner never sees it. Check the server from a second terminal instead, `curl -s http://localhost:5000/api/version` (it prints the version), then stop it. Starting the server creates `calendar.db`, `calendar.db-shm` and `calendar.db-wal` in the app folder; delete all three after your last check so the unit ships empty.

### First boot: the setup wizard

The first time the app starts on a unit (no `setup` record in `data/config/dashboard.json`), it opens a full-screen setup wizard instead of the dashboard. Everything is done by touch with the on-screen keyboard:

1. **Welcome.**
2. **Network** — lists nearby Wi-Fi networks (strongest first); tap one, type the password, **Connect**. A hidden network has a "Network not listed? Type its name" option. With Ethernet plugged in, or a saved network that comes up on its own, the step confirms in one line and moves on. Network cannot be skipped.
3. **Time zone** — a searchable list of North American and European zones (every other zone is one tap away, under "Somewhere else?"), starting on the zone the unit is set to now, with the current time shown so a wrong zone is obvious.
4. **Google Calendar** — tap **Connect Google** to sign in on the kiosk ([step 7](#7-connect-your-google-account-on-the-kiosk)). Google's page sends you back to this step, now showing the account, and **Continue** moves on. If Google is already connected (a sign-in or a service-account key file), the step says so. Self-hosting with a service account instead? **Set up manually (self-hosting)** first warns that this takes significant setup on a computer; **Continue with manual setup** leaves the wizard and shows the key-file steps ([Appendix A](#appendix-a--advanced-google-service-account)). The wizard opens again at the next start, so once the key file is in place, tap through it to **Done**. Or **Skip this step**.
5. **Weather** — the same postal-code lookup as **Settings → System → Weather**.
6. **Done** — the dashboard appears.

Every step but Network has **Skip this step**, and the whole wizard can be replayed later from **Settings → System → Run setup again** (or open **Wi-Fi** / **Time zone** there directly). Nothing changes until you confirm it in a step.

The wizard also opens — on the Network step only — if the unit **boots** with no network at all (for example after moving house): it waits about 90 seconds for NetworkManager to bring a saved connection up first, and moves on by itself the moment one does. (With no Wi-Fi network saved and no cable plugged in there is nothing to wait for, and the screen opens after about 30 seconds. It still moves on by itself if a connection appears.) If the router is simply off, tap **Continue without network**: chores, dinner and the calendar you already have keep working, and the calendar and weather update again once the network is back. That screen does not come back while the dashboard runs, and a network drop while the dashboard is running never opens it.

The Network and Time zone steps need NetworkManager (`nmcli`), `timedatectl` and the polkit rule in [step 11](#let-the-app-change-wi-fi-and-the-time-zone-polkit). On a computer without them (a laptop running `npm run dev`) those two steps say "managed outside Rootboard" and pass.

---

## 10. Set up auto-start kiosk mode

The goal: when the Pi boots, the app starts as a service, the desktop logs in by itself and opens Firefox fullscreen on the calendar, and the screen never sleeps.

Everything here uses files the project ships in `scripts/kiosk/`. They ran on a Raspberry Pi 5 with the December 2026 image; `scripts/kiosk/README.md` says what has and has not been proven for each. In the commands below, replace `pi` and `/home/pi/calendar-app` if your user or folder is different.

> **Coming from an earlier version of this guide?** It had you create `/home/pi/kiosk.sh` (Chromium) and an autostart entry for it. Remove both before you continue (`rm ~/kiosk.sh ~/.config/autostart/calendar-kiosk.desktop`): that script starts the app's supervisor itself, and two supervisors fight over port 5000.

### 10.1 Disable screen blanking permanently

```bash
sudo raspi-config nonint do_blanking 1
```

### 10.2 Run the app as a service

```bash
cd /home/pi/calendar-app
sed -e "s#<kiosk-user>#pi#g" -e "s#<app-folder>#/home/pi/calendar-app#g" scripts/kiosk/rootboard.service \
  | sudo tee /etc/systemd/system/rootboard.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now rootboard.service
```

Check it: `curl -s http://localhost:5000/api/version` prints the version, and `systemctl is-active rootboard` says `active`. The app's log is in the journal: `journalctl -u rootboard`.

The service runs `scripts/start.sh`, the supervisor described in [step 11](#11-make-the-app-survive-crashes-and-updates). It also tells the app where `scripts/kiosk/return-to-rootboard.sh` is: Google's sign-in pages have no link back, so if a sign-in has not returned after five minutes the app uses that script to put Rootboard back on screen. The script has to be marked executable. A Git clone keeps the mark; if you copied the app from Windows or unpacked a zip (Options B to D), run `chmod +x scripts/kiosk/return-to-rootboard.sh`. The app's log says so at start when the mark is missing.

### 10.3 Give Firefox its kiosk settings

```bash
cd /home/pi/calendar-app
sudo install -m 0644 -o root -g root scripts/kiosk/firefox/rootboard.js /usr/lib/firefox/browser/defaults/preferences/
sudo install -D -m 0644 -o root -g root scripts/kiosk/firefox/policies.json /etc/firefox/policies/policies.json
```

The first file is the zoom and cache settings from [step 4](#browser-zoom-and-cache-firefox). The second turns off Firefox's first-run pages, its default-browser question, password saving and telemetry, so a new unit opens straight onto Rootboard.

### 10.4 Open Firefox when the desktop starts

```bash
mkdir -p ~/.config/autostart
sed -e "s#<app-folder>#/home/pi/calendar-app#g" /home/pi/calendar-app/scripts/kiosk/rootboard-kiosk.desktop \
  > ~/.config/autostart/rootboard-kiosk.desktop
```

At login this runs `scripts/kiosk/start-firefox.sh`, which waits until the app answers and then opens `firefox --kiosk http://localhost:5000`. Waiting for the app, not for a fixed number of seconds, is what keeps Firefox's "Unable to connect" page off the screen on a slow boot.

### 10.5 Make the Pi log in to the desktop by itself

A card flashed with Raspberry Pi Imager already does: it boots to the desktop as the user you set there. If yours stops at a login screen:

```bash
sudo raspi-config nonint do_boot_behaviour B4
```

Reboot:
```bash
sudo reboot
```

About 75 seconds after power-on the calendar (or, on a new unit, the setup wizard) should be on screen, fullscreen, with no desktop or browser window on the way.

---

## 11. Make the app survive crashes and updates

The included `scripts/start.sh` is a supervisor:
- Runs the app
- Performs a health check on `http://localhost:5000/api/version`
- Restarts on crash
- Rolls back to the previous version if a fresh install fails its health check

The service from [step 10](#102-run-the-app-as-a-service) runs it, so you get this for free.

The supervisor advertises itself to the app via the `MANAGED_BY_SUPERVISOR=1` env var. The auto-update flow only calls `process.exit(0)` when this var is set, so it won't ever leave the kiosk dead waiting for a manual restart.

### Disk housekeeping

Updates need free space on the SD card. Clear the downloaded package files that `apt` keeps after every install or upgrade:

```bash
sudo apt-get clean
```

It deletes only the cached `.deb` files in `/var/cache/apt/archives/`, never installed software. Run it after any `apt` upgrade; Settings → System → Diagnostics shows how full the card is (see [Troubleshooting](#read-the-diagnostics-screen-first)).

### Let the app change Wi-Fi and the time zone (polkit)

The setup wizard joins Wi-Fi and sets the time zone by running `nmcli` and `timedatectl` as the **same ordinary user the app runs as**: the `User=` of the service from step 10. It never uses `sudo` or root. A polkit rule shipped in `scripts/polkit/` lets that user do a short, fixed list of things without a password prompt: change system connection profiles, activate connections, scan for Wi-Fi, set the time zone, and restart the unit or turn it off (**Settings → System → Power**).

The rule grants these to a group, not a named user, so install it like this (replace `<kiosk-user>` with that user):

```bash
cd /home/pi/calendar-app
sudo groupadd --system rootboard-system
sudo usermod -aG rootboard-system <kiosk-user>
sudo install -m 0644 -o root -g root scripts/polkit/50-rootboard-network.rules /etc/polkit-1/rules.d/
```

polkit reads the new file straight away, but **restart the app** (or reboot) afterwards: an app that was already running does not pick up its user's new group.

To check it took, change the time zone through the running app to a zone it is **not** on, then back (setting the zone it already has proves nothing: that succeeds with no rule at all):

```bash
curl -s -X POST -H "Content-Type: application/json" -d '{"timezone":"UTC"}' http://localhost:5000/api/system/timezone
# → {"status":"set","timezone":"UTC"}   and `timedatectl` now says UTC
# then set your own zone back the same way
```

`{"message":"Rootboard couldn't change the time zone."}` means the rule or the group membership is missing, or the app was not restarted.

**Set up before v1.9.6?** Restart and Turn off need the newer copy of this rule, and an app update does not replace it: it is a system file. Run the `sudo install` line above once more (the group and the user are already in place) and restart the app. Until then both buttons answer "This Rootboard isn't set up to restart or turn itself off."

Without the rule the wizard still works, but its Wi-Fi and Time zone steps report that they couldn't make the change. Wi-Fi passwords entered in the wizard are stored by NetworkManager in its own system connection profile, never in the app's files or logs.

---

## 12. Wi-Fi reliability on a headless Pi

A kiosk that lives on Wi-Fi for months will eventually hit a bad patch: a mesh system shuffles clients between its radios, a neighbour's network changes channel, the signal dips for an hour. Most of the time the Pi reconnects on its own and you never notice. One failure mode does **not** heal itself, and it looks like an app bug (weather stops updating, calendars go stale) when the app is fine:

When the access point forces a reconnect and the 4-way handshake fails on the live connection, NetworkManager treats it the way it treats a wrong password: it asks a "secret agent" for new credentials. On a headless kiosk there is no desktop session to answer, so the activation fails with `no-secrets` and NetworkManager **blocks autoconnect for that profile until the next reboot**. The link itself is fine; nothing will retry.

The steps below make the problem visible (persistent logs), remove a common trigger (power saving), and add a watchdog that retries the connection. The last two steps are for mesh and multi-access-point networks, where the forced reconnects come from.

Throughout, `<connection-name>` is the name of the NetworkManager connection profile. It is often the network name, but an image configured with Raspberry Pi Imager calls it `preconfigured`, so check with:

```bash
nmcli -t -f NAME,DEVICE con show
```

### 12.1 Keep logs across reboots

Raspberry Pi OS keeps the system journal in RAM, so after an outage that ends in a power-cycle the evidence is gone. The OS ships `/usr/lib/systemd/journald.conf.d/40-rpi-volatile-storage.conf`, which forces `Storage=volatile`. Drop-ins apply in filename order, so the override has to sort after that file:

```bash
sudo mkdir -p /etc/systemd/journald.conf.d
sudo tee /etc/systemd/journald.conf.d/zz-persistent.conf >/dev/null <<'EOF'
[Journal]
Storage=persistent
SystemMaxUse=200M
SystemKeepFree=1G
EOF
sudo systemctl restart systemd-journald && sudo journalctl --flush
```

Verify — the current boot is listed now, and earlier boots stay listed after the next reboot:

```bash
journalctl --list-boots
```

### 12.2 Turn off Wi-Fi power saving on the connection profile

Step 3 set the global default in `/etc/NetworkManager/conf.d/`. Set it on the connection profile as well, so it survives the profile being re-created and shows up in `nmcli con show <connection-name>`:

```bash
sudo nmcli con modify <connection-name> 802-11-wireless.powersave 2
```

The setting takes effect when the connection is re-activated. Re-activating over SSH drops your session halfway through, so detach the command before running it (`sudo` runs in the foreground, so it can still ask for your password; only `nmcli` is detached):

```bash
sudo sh -c 'nohup nmcli con up <connection-name> >/dev/null 2>&1 &'
```

Reconnect after about 30 seconds and verify:

```bash
iw dev wlan0 get power_save
# expect: Power save: off
```

### 12.3 Add a `wifi-selfheal` watchdog timer

This timer exists because of the `no-secrets` failure described above: once NetworkManager has blocked autoconnect on a headless box, the kiosk sits offline until someone power-cycles it. An explicit `nmcli con up` clears that block, so every minute the timer checks the Wi-Fi interface and asks NetworkManager to bring the profile back up whenever it is neither connected nor in the middle of connecting.

**Building a unit for someone else,** where no network is known yet? Use the version the project ships instead of the script below. It needs no connection name: it asks NetworkManager to bring the Wi-Fi device up with whichever saved network is in range, and stays silent while none is saved. It has run quietly on a Pi, but has not yet had to clear a real `no-secrets` block, so on your own kiosk the script below, with its named connection, is the proven one.

```bash
sudo install -m 0755 /home/pi/calendar-app/scripts/kiosk/wifi-selfheal.sh /usr/local/sbin/wifi-selfheal
```

Then skip to "The service and timer". Otherwise, the script — **edit `<connection-name>` on the `CON=` line before pasting**; the heredoc is quoted, so nothing is substituted for you:

```bash
sudo tee /usr/local/sbin/wifi-selfheal >/dev/null <<'EOF'
#!/bin/sh
# Re-activate the Wi-Fi connection when NetworkManager has given up on it.
CON="<connection-name>"
STATE=$(nmcli -t -f DEVICE,STATE dev status | awk -F: '$1 == "wlan0" { print $2 }')
case "$STATE" in
  connected*|connecting*) exit 0 ;;
esac
logger -t wifi-selfheal "wlan0 is '${STATE:-missing}', bringing up $CON"
if nmcli -w 40 con up "$CON"; then
  logger -t wifi-selfheal "reconnected"
else
  logger -t wifi-selfheal "nmcli con up failed"
fi
EOF
sudo chmod 755 /usr/local/sbin/wifi-selfheal
```

The service and timer:

```bash
sudo tee /etc/systemd/system/wifi-selfheal.service >/dev/null <<'EOF'
[Unit]
Description=Re-activate Wi-Fi when NetworkManager has given up on it
After=NetworkManager.service
Wants=NetworkManager.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/wifi-selfheal
EOF

sudo tee /etc/systemd/system/wifi-selfheal.timer >/dev/null <<'EOF'
[Unit]
Description=Check the Wi-Fi link every minute

[Timer]
OnBootSec=90s
OnUnitActiveSec=60s
AccuracySec=5s

[Install]
WantedBy=timers.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now wifi-selfheal.timer
```

Check it:

```bash
systemctl list-timers wifi-selfheal.timer   # next and last run
journalctl -t wifi-selfheal                 # every time it had to act
```

While the link is healthy the script exits without logging, so an empty `journalctl -t wifi-selfheal` is the good outcome. Entries there tell you when, and how often, the connection needed help.

### 12.4 Optional: pin the connection to the nearest radio

On a mesh system, or any network with several access points sharing one name, the Pi's Wi-Fi supplicant roams on its own: it background-scans and hops to whichever radio looks marginally better, and every hop is a reconnect. A wall-mounted kiosk never moves, so pin it to the radio it should always use. Find that radio's BSSID (its MAC address) — the `IN-USE` column marks the current one:

```bash
nmcli -f IN-USE,BSSID,SIGNAL,CHAN,SSID dev wifi list
```

Then pin and re-activate (detached, as in 12.2):

```bash
sudo nmcli con modify <connection-name> 802-11-wireless.bssid <bssid-of-nearest-radio>
sudo sh -c 'nohup nmcli con up <connection-name> >/dev/null 2>&1 &'
```

**Trade-off:** if that radio disappears (the mesh node is rebooted, moved or replaced) the Pi waits for it instead of joining another. Undo with:

```bash
sudo nmcli con modify <connection-name> 802-11-wireless.bssid ""
```

### 12.5 On a mesh router: exclude the kiosk from client steering

Mesh systems also move clients from the router side. Features called "roaming assistance", "client steering" or "band steering" send the client an 802.11v transition request and, when the client doesn't move, disconnect it to force the hop. The Pi's onboard Wi-Fi firmware does not act on those requests (observed on the Pi models Rootboard has run on), so it gets kicked repeatedly — exactly the forced reconnect that leads to the `no-secrets` block above. Most mesh routers let you exempt a device from steering (often a "roaming block list" or "steering exclusion", keyed by the device's Wi-Fi MAC address). Find the Pi's:

```bash
cat /sys/class/net/wlan0/address
```

Add that address to the exclusion list in the router's admin interface. Afterwards, `journalctl -u NetworkManager` should stop showing unexplained reconnects every few minutes.

---

## Building a unit for someone else: seal it and check it

Only for a card that is going to another household. A kiosk for your own home skips this section.

Do it last, after steps 1 to 12, over SSH (the screen goes to the desktop when the browser stops). Two things to know first:

- **Build over a network cable.** A unit that joined Wi-Fi during the build has that network saved, and it must not ship. Deleting it ends an SSH session that runs over Wi-Fi, so on a Wi-Fi build do this section with a keyboard at the unit.
- **If you signed in to Google on this unit to try it, sign out in Settings first.** Deleting the file alone leaves the unit's access listed in your Google account.

```bash
# 1. Stop the app and the browser: anything still running writes its files again.
sudo systemctl stop rootboard
pkill firefox

# 2. Remove what the build left behind. The Google sign-in client stays.
cd /home/pi/calendar-app
rm -f calendar.db calendar.db-wal calendar.db-shm
find data -mindepth 1 ! -name google-oauth-client.json -delete
rm -rf ~/.npm ~/.cache/node-gyp ~/.cache/mozilla ~/.config/mozilla ~/.mozilla
rm -f ~/*.log ~/.xsession-errors ~/.xsession-errors.old
# If the unit took an update while you tried it: the backup that update kept.
rm -rf .update-backups .update-temp
# If your own touchscreen was plugged in: the line the system wrote for it.
# The owner's screen gets its own the first time it is plugged in.
rm -f ~/.config/labwc/rc.xml

# 3. Forget any Wi-Fi network the build joined.
nmcli -t -f NAME,TYPE connection show | sed -n 's/:802-11-wireless$//p' \
  | while IFS= read -r name; do sudo nmcli connection delete "$name"; done

# 4. Keep this shell's own history off the card.
unset HISTFILE
rm -f ~/.bash_history

# 5. Check.
bash scripts/image-check.sh --expect-version <release>
```

The check only reads. Each line states something that should be true of a card ready to hand over: nothing of yours on it (a saved Wi-Fi network, your calendar, a Google sign-in, your shell history), and everything its owner needs (the Google sign-in client, the setup wizard armed, Wi-Fi switched on, the service, the Firefox settings). `ok` means it is true and `FAIL` means it is not; the line says what it found. A `WARN` line is for you to read and decide, such as an SSH key of yours that can still log in. Fix every `FAIL` and run it again until it ends with `PASSED`.

Then empty the journal and shut down:

```bash
sudo journalctl --rotate && sudo journalctl --vacuum-time=1s
sudo shutdown now
```

**An owner's password, if they should be able to log in** (to work on the unit themselves, or to let their own AI assistant in over SSH). A card flashed as in step 2 with a key and no password accepts no password login. Before the last shutdown: set the password for the kiosk's user yourself (`sudo passwd <kiosk-user>`; choose a real one, since this login has full control of the unit), change `PasswordAuthentication no` to `yes` in `/etc/ssh/sshd_config.d/50-cloud-init.conf`, run `sudo systemctl reload ssh`, and test one login with the password and no key (`ssh -o PubkeyAuthentication=no <kiosk-user>@<kiosk-address> true`). Give the owner the address, the login name and the password, and tell them `passwd` changes it. On the December 2026 image the setting was still in place after a reboot.

**Your own key comes off last.** The check's WARN line about `~/.ssh/authorized_keys` is your key. Remove it in the same command as the shutdown (`rm -f ~/.ssh/authorized_keys`), because after that you cannot log in again without the owner's password.

Do not start the unit again to look. Starting the app creates `calendar.db` again and opening the browser creates a Firefox profile, so the next power-on belongs to its owner. They get the setup wizard's Welcome screen.

---

## 13. Updating the app

### Built-in auto-update (recommended)
- The app checks GitHub releases daily at 8 AM.
- When a new version is available, you'll see a notification banner.
- Tap **Update Now**, and the app downloads, installs, builds, and restarts itself. Your `.env`, calendar data, and Google login are preserved.
- A backup of the previous version is taken before every update. **Settings → Roll Back** restores it.

### Manual check
**Settings → System → Check for Updates** anytime.

### Stable or beta
**Settings → System → Updates → Release channel** picks which releases this kiosk gets:
- **Stable** (default): normal releases only.
- **Beta**: also gets pre-releases, a few days before stable. They may have rough edges.

The choice is saved in `data/config/dashboard.json`, so it survives updates. To preset it on a new install, put `UPDATE_CHANNEL=beta` in `.env` (the Settings choice wins once made).

Switching from Beta back to Stable does not downgrade: a kiosk running a beta keeps it until a newer stable release comes out. To go back sooner, use **Roll Back** (it restores the version from before the last update).

### Manual update from the terminal (Git clone option)
```bash
cd /home/pi/calendar-app
git pull origin main
npm install
rm -rf dist
npm run build
# Restart the app:
sudo systemctl restart rootboard
```

---

## 14. Troubleshooting

### Read the diagnostics screen first
Before opening a terminal, tap **Settings → System → Diagnostics** on the kiosk. It works even when Google Calendar isn't connected (if a "Google Calendar Not Connected" box is covering the screen, tap **Close** first). Rows that probably need fixing have a warning mark:

| Row | What it tells you |
|---|---|
| Google Calendar | Whether the key file is there and loaded, and the error if not |
| Calendar sync | When events last synced, and the last sync error |
| Weather | When the forecast last updated, and why it failed |
| Network / Internet | Whether the Pi has a network address, and whether its last weather or calendar request reached the internet |
| Wi-Fi self-heal (24 h) | How many times the [`wifi-selfheal` timer](#123-add-a-wifi-selfheal-watchdog-timer) had to reconnect. "Not available" means the timer isn't installed, or the app's user can't read the system journal (fix: `sudo usermod -aG systemd-journal <service-user>`, then restart the service) |
| Updates / Supervisor | The last update check, and whether the app can restart itself after an update |
| Disk, Widgets, Config | How full the SD card is (warns above 80 % used or under 1 GB free), widget folders that failed to load, a damaged `data/config/dashboard.json` |

**Show details** shows the app's last log lines. **Copy** copies the whole screen as text you can paste to whoever is helping you, or to your own AI assistant: it never contains your Wi-Fi name, the kiosk's name or IPv4 address, email addresses or tokens.

The entries below are the terminal steps for when the diagnostics screen points at a problem.

### "Service account key file could not be loaded"
Diagnostics shows **Google Calendar: Not set up (no key file)** or **Not connected** with the reason. The app can't find or parse the JSON key file. Check, in order:
```bash
# 1. Does the file actually exist where .env says it does?
grep GOOGLE_SERVICE_ACCOUNT_KEY_FILE /home/pi/calendar-app/.env
ls -la /home/pi/calendar-app/service-account.json

# 2. Is it valid JSON?
node -e "JSON.parse(require('fs').readFileSync('/home/pi/calendar-app/service-account.json'))"
```
If the path in `.env` is relative (like `./service-account.json`), it's resolved against the app folder — the file must live at `/home/pi/calendar-app/service-account.json`.

### Calendars load but show no events
If Diagnostics shows a **Calendar sync** error, that error says why. Signed in with Google, check that the calendars are switched on in Settings → Calendars. With a service account, it doesn't have access to those calendars yet. Re-do [A.6](#a6--share-each-calendar-with-the-service-account): share each calendar in Google Calendar with the `client_email` from the JSON key file. After sharing, refresh the calendar in the kiosk (the header refresh button).

### `EADDRINUSE: address already in use :::5000`
A previous instance is still running:
```bash
kill -9 $(lsof -t -i:5000) 2>/dev/null
```

### Stale build after an update
Always run:
```bash
rm -rf dist && npm run build && npm start
```

### Touchscreen taps register at the wrong location
Most likely the touch device is mapped to the wrong display output. `wlr-randr` lists the outputs; set `mapToOutput` on your touch device's line in `~/.config/labwc/rc.xml` ([step 4](#touch-mouse-emulation-recommended-off)), then run `kill -HUP "$(pgrep -x labwc)"`.

### A mouse cursor is visible
Unplug any mouse or wireless receiver; a touchscreen alone shows no arrow. If one stays, note what you see and report it: hiding the cursor on the Pi's Wayland desktop is not settled yet.

### Screen still goes black after ~10 minutes
Screen blanking is still on. Turn it off and reboot:
```bash
sudo raspi-config nonint do_blanking 1
```

### Wi-Fi disconnects after hours of idle
Diagnostics shows **Wi-Fi self-heal (24 h)**: a few reconnects a day means the timer from Step 12 is doing its job; many means the link itself needs attention. Re-apply the power-save fix from Step 3:
```bash
sudo iw dev wlan0 set power_save off
```
And confirm `/etc/NetworkManager/conf.d/wifi-powersave-off.conf` exists.

If the Pi stays offline until it is rebooted — `journalctl -u NetworkManager` shows an activation failing with `no-secrets` — NetworkManager has blocked autoconnect on the profile. Step 12 explains why and sets up a `wifi-selfheal` timer that clears it: see [Wi-Fi reliability on a headless Pi](#12-wi-fi-reliability-on-a-headless-pi).

### App is unreadable / wrong size on a non-21.5" screen
The layout is built for 1920×1080. On a higher-resolution screen everything is smaller; set the display to 1920×1080 in **Preferences → Screen Configuration**. Browser zoom is pinned to 100 % on a kiosk (step 4), so it cannot be used for this.

### Event form dates look swapped (e.g. 02/07/2026 for July 2)
The Pi's system locale is `en_GB` (the Raspberry Pi OS default), so the browser renders date fields day-first. The stored dates are correct — only the display order differs. Fix:
```bash
sudo raspi-config nonint do_change_locale en_US.UTF-8
sudo reboot
```

### Restart the kiosk, or turn it off
**Settings → System → Power** has **Restart** and **Turn off**; each asks first. After Turn off the unit starts again when you unplug it and plug it back in (a Raspberry Pi 5 also has a power button). Both work only on the kiosk's own screen, and both wait while an update is being installed. If a button says the unit isn't set up to restart or turn itself off, see [step 11](#let-the-app-change-wi-fi-and-the-time-zone-polkit).

### Need to access the Pi remotely
To read the app's state or call its API from a laptop, [pair the laptop](#15-use-the-api-from-a-laptop-on-your-network-pairing); no SSH needed. For the operating system itself, with SSH enabled (Step 2):
```bash
ssh pi@<PI_IP>
# logs:
journalctl -u rootboard -f
```

---

## 15. Use the API from a laptop on your network (pairing)

The kiosk's own screen can always use the app. Any other device on your Wi-Fi has to be paired first, so nothing else on the network can read or change your calendar.

1. On the kiosk, tap **Settings → System → Pair a device**. It shows a 6-digit code for 5 minutes and the address to send it to.
2. On the laptop (or tell your AI assistant to do this):
   ```bash
   curl -X POST http://<KIOSK_IP>:5000/api/pair \
     -H 'Content-Type: application/json' \
     -d '{"code": "123456", "name": "my-laptop"}'
   ```
   The reply contains a `token` that starts with `rbp_`. Keep it private: whoever has it can read and change the kiosk's calendar and settings.
3. Send the token on every call:
   ```bash
   curl http://<KIOSK_IP>:5000/api/system/diagnostics?view=full \
     -H 'Authorization: Bearer rbp_...'
   ```
4. To remove a device, tap **Revoke** next to it on the same screen. To remove every device at once over SSH, delete `data/paired-devices.json`.

Without pairing, a device on the network can only read the app version and the redacted diagnostics (the same text the **Copy** button gives). A wrong code 5 times cancels the code; show a new one on the kiosk. Updates and roll-backs can only be started from the kiosk screen, paired or not.

For a hosted or development install with no touchscreen, `LAN_API_OPEN=true` in `.env` turns pairing off (the app logs a warning at startup). Don't set it on a kiosk on a shared Wi-Fi.

---

## Quick reference

| Path | What it is |
|------|-----------|
| `/home/pi/calendar-app` | The application |
| `/home/pi/calendar-app/.env` | Your secrets and config |
| `/home/pi/calendar-app/calendar.db` | SQLite database (events) |
| `/home/pi/calendar-app/service-account.json` | Google service account JSON key (gitignored, never leaves the Pi) |
| `/home/pi/calendar-app/.update-backups/` | Auto-update rollback snapshots |
| `/home/pi/calendar-app/data/paired-devices.json` | Paired laptops/agents (token hashes only; delete to revoke all) |
| `/home/pi/calendar-app/data/google-oauth.json` | Google sign-in tokens (mode 0600, never leave the Pi; Sign out deletes it) |
| `/home/pi/calendar-app/data/google-oauth-client.json` | Google sign-in client (Desktop app JSON from Google Cloud; mode 0600; never in git) |
| `/etc/systemd/system/rootboard.service` | Runs the app at boot (from `scripts/kiosk/`) |
| `/home/pi/.config/autostart/rootboard-kiosk.desktop` | Opens Firefox in kiosk mode at login |
| `/usr/lib/firefox/browser/defaults/preferences/rootboard.js` | Firefox kiosk settings (no zoom, small cache) |
| `/etc/firefox/policies/policies.json` | Firefox policies (no first-run pages, no password saving) |
| `journalctl -u rootboard` | The app's log |

---

## Appendix A — Advanced: Google service account

The advanced alternative to [step 7](#7-connect-your-google-account-on-the-kiosk): the kiosk talks to Google Calendar using a **service account** — a Google identity that belongs to the app itself. The Pi authenticates with a JSON key file, so there's no browser sign-in, no consent screen, and the kiosk never gets logged out. This takes about 5 minutes.

### A.1 — Create the Cloud project
1. Go to <https://console.cloud.google.com/>.
2. Click the project dropdown → **New Project**.
3. Name it `Calendar Kiosk` and click **Create**.
4. Make sure the new project is selected at the top of the page.

### A.2 — Enable the Calendar API
1. Go to <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com>.
2. Click **Enable**.

### A.3 — Create the service account
1. Go to <https://console.cloud.google.com/iam-admin/serviceaccounts>.
2. Click **+ Create Service Account** at the top.
3. **Service account name:** `calendar-kiosk` (the ID auto-fills — leave it).
4. Click **Create and Continue**.
5. Skip the optional "Grant this service account access to project" step — click **Continue**, then **Done**.

### A.4 — Generate a JSON key
1. In the service account list, click the account you just created.
2. Open the **Keys** tab at the top.
3. Click **Add Key → Create new key**.
4. Choose **JSON** and click **Create**. A JSON file downloads.
5. Open the file in a text editor and note the **`client_email`** value — it looks like `calendar-kiosk@your-project-id.iam.gserviceaccount.com`. You'll need it in A.6.

> **Treat the JSON file like a password.** Anyone with it can read every calendar shared with the service account. Don't commit it to git or post it anywhere — the project's `.gitignore` already excludes `service-account.json`.

### A.5 — Copy the JSON key onto the Pi
Place the file inside the app folder and rename it to `service-account.json`.

```bash
# From your laptop:
scp ~/Downloads/your-key-file.json pi@<PI_IP>:/home/pi/calendar-app/service-account.json

# Verify on the Pi:
ls -la /home/pi/calendar-app/service-account.json
```

USB-drive equivalent: copy the JSON onto a USB stick → plug it into the Pi → drag it into `/home/pi/calendar-app` and rename it to `service-account.json`.

### A.6 — Share each calendar with the service account
A new service account has zero access. You have to explicitly share every calendar you want the kiosk to display.

1. Open <https://calendar.google.com/> on a regular computer.
2. In the left sidebar under **My calendars**, hover a calendar → three-dot menu → **Settings and sharing**.
3. Under **Share with specific people or groups**, click **Add people and groups**.
4. Paste the service account's `client_email` from the JSON file.
5. Set permission to **Make changes to events** (lets the kiosk create events later) and click **Send**. No email is sent — service accounts don't receive notifications.
6. Repeat for every calendar you want displayed.

Then set `GOOGLE_SERVICE_ACCOUNT_KEY_FILE` in `.env` (step 8) and restart the app.
