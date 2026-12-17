# 0029 — The kiosk's start-up files live in the repo, and Firefox is set system-wide
Date: 2026-12-16
Status: accepted

## Decision

- **The files that start a kiosk are in `scripts/kiosk/`**: the systemd unit
  that runs the app under `scripts/start.sh`, the script and desktop
  autostart entry that open Firefox in kiosk mode, the Firefox settings, and
  a Wi-Fi watchdog. `INSTALLATION.md` steps 10 to 12 install them with
  `sed` and `install`; nobody pastes a script out of the guide.
- **The app runs as a systemd unit, and the browser starts from the desktop
  session.** The unit owns the app (boot order, restart, the journal); the
  session's autostart only opens Firefox, after the app answers.
- **Firefox settings are system-wide defaults**, in
  `/usr/lib/firefox/browser/defaults/preferences/rootboard.js`, plus a
  policies file in `/etc/firefox/policies/`. They replace the `user.js` in
  the kiosk's Firefox profile that decision 0013 and the guide's step 4
  described.
- **The Wi-Fi watchdog in `scripts/kiosk/` takes no connection name.** It
  brings the Wi-Fi device up with whichever saved network is in range.

## Why

- **The repo could not build a kiosk.** The guide described a Chromium
  `kiosk.sh`; the service the reference kiosk really used was written down
  nowhere. A unit could only be built by the person who remembered how.
- **Two supervisors fight.** The old `kiosk.sh` started `scripts/start.sh`
  itself. Anyone who also had a service ran two on port 5000. One owner for
  the app, the unit, removes the choice.
- **`user.js` needs a profile that does not exist yet.** A card built for
  someone else must ship with a fresh Firefox profile, and Firefox creates
  the profile on first start, after the card is sealed. A system-wide
  default applies to a profile that is created later. Raspberry Pi OS sets
  its own Firefox defaults the same way (`raspberrypi.js`).
- **A shipped card does not know its network.** The guide's watchdog needs
  the connection's name typed into it. On a unit built for someone else
  there is no connection until the owner joins Wi-Fi in the setup wizard.

## What was seen

On a Raspberry Pi 5 with the December 2026 image (2026-12-15): after a
reboot the unit came up by itself in the setup wizard, full screen, about
75 seconds after power-on, on a brand-new Firefox profile, with no desktop,
welcome tab or prompt on the way. The watchdog stayed silent with nothing
saved and on a healthy link.

## Not settled

- Whether `nmcli device connect` clears NetworkManager's blocked-autoconnect
  state the way `nmcli con up <name>` does. The named script in the guide's
  step 12.3 stays the proven one for a kiosk whose network is known.
- Hiding a mouse cursor on the Pi's Wayland desktop. A touchscreen alone
  shows none.
- Whether touch mouse emulation has to be off. The on-screen keyboard opened
  with the operating system's default left on.

## Supersedes

The "`user.js`" half of decision 0013: the same preferences, set in a
different file. Decision 0013's reasons for pinning zoom off are unchanged.
