# 10 — Operating-system updates on a kiosk nobody looks behind

**Status:** Not started. Parked by the founder on 2026-12-17: written down
so it can be picked up when he schedules it. It is not part of the first
shipped unit.
**Type:** System set-up files + install-guide step + one small app feature
(a Diagnostics row and a restart notice). One session to build, then a
soak on the reference kiosk before any shipped unit gets it.
**Depends on:** nothing unbuilt. Uses the Restart button (decision 0030)
and the Diagnostics screen (brief 05).
**Needs:** the reference kiosk, left running with the change for at least
two weeks, and a way to read its log afterwards.
**Unblocks:** nothing waits on it.
**Closes in `TASKS.md`:** "Operating-system updates on a kiosk (brief 10)".

---

## 1. Goal

A Rootboard keeps its operating system's security fixes current by itself,
quietly, and its owner can see that it does.

The problem, in the founder's words (2026-12-17): the kiosk is full screen,
so a Raspberry Pi update "will not be easy to see, nor will it be easy to
actually do on the Pi with the kiosk in full screen mode and Rootboard
running." Rootboard updates itself from its own releases; the system
underneath (the kernel, the browser, Node, the network stack) does not. A
unit that is never touched falls behind on security fixes for as long as it
hangs on the wall.

## 2. Decisions

### Decided (founder, 2026-12-17)

| # | Decision |
|---|---|
| 1 | The first unit that goes to another household ships **without** automatic operating-system updates. Its build runs a full system update, so it leaves current. |
| 2 | Automatic updates are wanted, and are built from this brief when he schedules it. |
| 3 | They are tried on the at-home unit first. No shipped unit gets them before that soak has passed. |

### Proposed by the agent, not yet decided

These are the starting position for the session that builds this. Each is
open until the founder says yes.

| # | Proposal | Why |
|---|---|---|
| 4 | **Security fixes only, installed automatically.** Debian's own tool for this (`unattended-upgrades`), limited to Debian's security updates. | Nobody sees a prompt behind a kiosk, so the real choices are "never" and "by itself". Security-only is the conservative part of "by itself": small, well-tested changes. |
| 5 | **Everything else stays manual**: the kernel, the desktop and the browser from Raspberry Pi's own archive, and Node from its own source. One documented command an owner or their agent runs a few times a year. | Those change more and break more. A kiosk that breaks itself at night in another house is worse than one that is a little old. Whether the browser belongs in the automatic set is the first thing to settle (§3, step 1): it is the most exposed program and the one most likely to change how the kiosk behaves. |
| 6 | **Rootboard shows it**: a Diagnostics row with whether system updates are on, when the last one was installed, and whether a restart is needed. | The owner should be able to see what their unit does by itself (the WYSIWYG principle), and whoever helps them should be able to read it from the copyable Diagnostics text. |
| 7 | **A restart is asked for, not taken.** When a fix needs a restart, Rootboard says so and the owner uses Settings → System → Power → Restart. | A screen that restarts itself unannounced looks broken. Automatic restarts at night are the alternative if notices get ignored; decide after the soak. |
| 8 | **Units already in a home get it by one command**, like the Power buttons' permission (decision 0030): it is a system change, and an app update cannot make it. | The app runs as an ordinary user and installs no system software. |

## 3. Work

1. **Find out what a stock unit already does.** Not known yet; nothing
   below should be built on a guess. On a fresh December 2026 image:
   is `unattended-upgrades` installed; which `apt` timers run and what
   they do; does the desktop's own update checker run behind the kiosk and
   contact anything; which archive does the browser come from, and which
   does Node; what would a security-only run have installed over the last
   three months (its dry run says).
2. **The set-up files**, in `scripts/kiosk/` beside the others (decision
   0029): the tool's configuration (which updates, when, no automatic
   restart, clean up downloaded packages so the card does not fill), and
   the install-guide step that installs them. The sealing check
   (`scripts/image-check.sh`) learns to look for them.
3. **Read-only state for the app**: when the last unattended run was, what
   it installed, and whether the system says a restart is needed. Read
   from files and the journal as the app's own user; no new privilege.
4. **The Diagnostics row and the restart notice** (proposals 6 and 7).
5. **Check it against the Power buttons.** While packages are being
   installed the system may hold a block on shutting down, and today the
   Power buttons then say the unit "isn't set up" (noted in the review of
   decision 0030). Find out whether an unattended run does this, and give
   that case its own sentence.
6. **Soak on the reference kiosk** for at least two weeks, then read its
   log: what was installed and when, whether anything on the screen
   changed, how much card space was used, what a power cut in the middle
   of a run leaves behind (try one on purpose).
7. **Roll out**: the install-guide step for new units, and the one command
   for units already in a home.

## 4. Acceptance

- A unit left alone for the soak has installed security fixes by itself,
  and the Diagnostics row says when.
- Nothing appeared on the kiosk's screen that an owner did not need to
  see, and the kiosk did not restart by itself.
- A fix that needs a restart shows the notice, and Restart clears it.
- A power cut during a run leaves a unit that starts, and whose next run
  finishes the job.
- The unit's card is no fuller after the soak than package clean-up
  explains.
- The guide's manual command for everything else was run once on the
  reference kiosk, and what it changed is written down.

## 5. Docs

- `INSTALLATION.md`: the new step, the manual command for everything
  else, and a plain statement that a unit set up this way contacts
  Debian's servers by itself to fetch security fixes.
- `docs/SPEC.md`: the Diagnostics row, the restart notice, the files.
- A decision record: why security-only, why a notice and not an automatic
  restart, what the soak showed.
- `scripts/kiosk/README.md`: what was and was not proven for the new
  files.

## 6. Founder decisions this needs

- Proposals 4 to 8 above.
- **What Rootboard says about it.** With this on, a unit contacts Debian's
  servers in the background, with no owner action each time. That is the
  operating system fetching its own fixes, not Rootboard collecting
  anything, but the unit is shipped configured that way. Whether the
  privacy policy needs a line, and its wording, is decided in Crucible-HQ,
  before a release that turns this on for anyone.
- **Whether the owner can switch it off** from Settings, and what the
  screen says when they do.

## 7. PR tier

At least a **soft flag** (principle 1, privacy): the change makes a unit
contact servers in the background that it does not contact today. The
session that builds it runs the triage again on the real diff.

## 8. Out of scope

Upgrading to a new major release of the operating system; updating the
Pi's bootloader; any update service run by Crucible; remote management of
a unit from outside its home.
