# Kiosk start-up files

The files that make a Raspberry Pi start Rootboard by itself. `INSTALLATION.md`
steps 10 to 12 install them; this page says what each one is and how far it
has been proven.

**Status: ran on a Raspberry Pi 5** (Raspberry Pi OS 64-bit, Debian 13, the
December 2026 image, labwc desktop) on the first clean-card build,
2026-12-15. After a reboot the unit came up by itself in the setup wizard,
full screen, with no desktop, Firefox welcome tab or prompt on the way.

**Ran again on a second Raspberry Pi 5** on 2026-12-17, the second
clean-card build, on the same image. That unit was set up on a touchscreen,
took an update through the app, was restarted and turned off from Settings,
and was then sealed for another household.

| File | What it does | Proven | Not yet proven |
|---|---|---|---|
| `rootboard.service` | Runs the app under `scripts/start.sh` (health check, restart, roll back a failed update) as a systemd unit. | Starts at boot, serves within about 12 s of power-on, and the app reports the supervisor. A unit started this way took an update through the app (v1.9.4 to v1.9.6, 2026-12-17): the app was gone for 4 s and came back by itself. | |
| `start-firefox.sh` | Waits for the app to answer, then opens `firefox --kiosk`. | Opens straight onto Rootboard on a brand-new Firefox profile. | The case where the app never answers. |
| `return-to-rootboard.sh` | Asks the running Firefox to show Rootboard again. The app runs it when a Google sign-in has not come back after five minutes (the unit sets `ROOTBOARD_RETURN_COMMAND`). | From outside the desktop session, a running kiosk Firefox was sent to another page and back to Rootboard. On 2026-12-17 it brought a kiosk back from Google's warning page, five minutes after the sign-in began, with nobody touching it. | Each use opens a tab; the page left behind stays loaded until Firefox restarts. A kiosk set up before this file existed does not get it from an update, which never rewrites the unit: add the unit's `Environment=ROOTBOARD_RETURN_COMMAND=` line by hand and restart the service. |
| `rootboard-kiosk.desktop` | Desktop autostart entry that calls `start-firefox.sh`. Goes in `~/.config/autostart/`. | Runs at login under labwc. | |
| `firefox/rootboard.js` | Firefox defaults for every profile: no zoom, a small disk cache, no restore-session prompt. | Read by Firefox 161; needs no existing profile. | That each preference has its effect on a touchscreen (pinch, double-tap). |
| `firefox/policies.json` | Turns off Firefox's first-run pages, default-browser check, password saving and telemetry. | No first-run page or prompt appeared. | The save-password prompt on the wizard's Wi-Fi field specifically. |
| `wifi-selfheal.sh` | The step 12.3 watchdog without a connection name, so it can be installed before the owner has joined any network. | Stays silent with no Wi-Fi saved and on a healthy link; Diagnostics shows its count. | That `nmcli device connect` clears the blocked-autoconnect state the way `nmcli con up <name>` does. It has not had to act yet. |

Placeholders (`<kiosk-user>`, `<app-folder>`) are filled in on the unit, never
in this repo. Never run this service and the old `kiosk.sh` from earlier
versions of the guide together: two supervisors fight over port 5000.
