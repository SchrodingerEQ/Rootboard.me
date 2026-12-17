# 0030 — Restart and Turn off from Settings, on the kiosk's own screen only
Date: 2026-12-17
Status: accepted

## Decision

- **Settings → System → Power has two buttons, Restart and Turn off**, each
  behind a confirmation. Founder, 2026-12-17: a kiosk had no way to be shut
  down but pulling the plug, and he asked for both.
- **The app asks systemd, as its own ordinary user.** `busctl` asks the login
  manager whether this user may do it with no password (`CanReboot`,
  `CanPowerOff`); only on "yes" does the app answer the screen and then run
  `systemctl --no-ask-password reboot` or `poweroff`. No `sudo`, no root, no
  helper program.
- **The permission comes from the polkit rule the install guide already
  installs** (`scripts/polkit/50-rootboard-network.rules`, same file name).
  It gains four actions for the `rootboard-system` group: restart and
  power-off, and the same two while someone else is logged in. Nothing that
  overrides a block set by another program (a package upgrade in progress)
  is granted.
- **Only the kiosk's own screen may do it.** `POST /api/system/power` is
  localhost-only and same-origin, like updates and Wi-Fi. A paired laptop is
  refused.
- **It waits for an update.** While an update or roll-back is being
  installed the kiosk refuses, and says why.
- **The answer goes out before the machine goes down.** The app is among the
  first things systemd stops, so it answers "started" and acts 1.5 seconds
  later. The screen says "Restarting…" or "Turning off…" in that time.

## Why

- **Why not `sudo` with a sudoers line:** the project already has one place
  where the kiosk's user is given a small, named set of system actions, with
  a test that pins the set down. A second mechanism would be a second thing
  to install, check and seal.
- **Why ask first and act second:** running the command and reading its error
  would tell the owner "it failed" after the fact, in systemd's words. The
  question to the login manager changes nothing and gives a plain answer the
  screen can turn into one sentence: this unit is not set up for it.
- **Why the same file name:** a unit that is already set up gets the new
  permission by running the guide's one `sudo install` line again; the newer
  copy replaces the older one in place.
- **Why kiosk-only:** anyone on the home network who has been given a pairing
  token could otherwise switch the household's screen off.

## What this leaves

- **An app update cannot change the rule.** It is a system file, installed
  with `sudo` when the unit is built. A kiosk set up before this release
  shows both buttons, and each answers that the unit isn't set up to restart
  or turn itself off until the install line is run again.
  `scripts/image-check.sh` now checks a card that is about to be handed over
  for the newer rule.
- **Turning it back on is physical.** After Turn off, the unit starts again
  when its power is unplugged and plugged back in; a Raspberry Pi 5 also has
  a power button. The confirmation says so.

## What was seen

- 2026-12-17, on a Raspberry Pi 5 with the December 2026 image and the
  earlier rule: the login manager answered "challenge" to `CanPowerOff` for
  the kiosk's user outside the desktop session, which is why the rule is
  needed.
- 2026-12-17, on a development laptop (no systemd): the Power section, the
  confirmation, and the refusal "This computer can't be restarted or turned
  off from Rootboard."
- Not yet seen: a restart or a power-off started from the screen on a unit
  with the newer rule.
