# Kiosk start-up files (drafts)

**Status: drafts, not yet run on a Pi.** Written on 2026-12-15 from the
fresh-start simulation, for the first clean-card build to prove or correct.
`INSTALLATION.md` does not point here yet; it will once they have run on
hardware (`TASKS.md`, "Fresh-start simulation follow-ups, Pi setup").

| File | What it is for | What the build must find out |
|---|---|---|
| `rootboard.service` | Runs the app under `scripts/start.sh` as a systemd unit. Replaces the `kiosk.sh` in `INSTALLATION.md` step 10, which starts the supervisor itself. Use one or the other, never both: two supervisors fight over port 5000. | Whether the unit should wait for anything else at boot. Whether the app's user can still scan Wi-Fi and set the time zone when started this way (the polkit rule in step 11 exists for this case). |
| `start-firefox.sh` | Starts `firefox --kiosk` once the app answers. Called from the desktop session's autostart. | The right autostart mechanism under labwc on the current Raspberry Pi OS, how to hide the cursor there, and what a brand-new Firefox profile shows on its first start. |
| `wifi-selfheal.sh` | The step 12.3 watchdog without a connection name, so it can be installed before the owner has joined any network. | Whether `nmcli device connect` clears the blocked-autoconnect state the way `nmcli con up <name>` does, and how it behaves while the owner is joining a different network in the setup wizard. |

Placeholders (`<kiosk-user>`, `<app-folder>`) are filled in on the unit, never
in this repo.
