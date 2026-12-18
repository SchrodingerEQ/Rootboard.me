# 09 — Golden image, recipient card, install-guide fixes, dress rehearsal

**Status:** Partly done by hand, 2026-12-17; the brief itself has not been run. One unit was built from `INSTALLATION.md` at v1.9.4 on a wiped card, taken through setup by the founder on a touchscreen (Wi-Fi, Google sign-in, the update to v1.9.6, Restart, Turn off), sealed with the guide's "seal it and check it" section, and passed `scripts/image-check.sh` (`TASKS.md`, "two hardware runs", has the detail). For that unit the founder decided on an owner's password with password login on (this brief's decision on SSH), and no automatic operating-system updates (brief 10). A one-page note for the box and a user manual were written for that owner outside this repo. **Not done:** the provision script (brief 06), so the build was by hand; a second, spare card; `docs/recipient-card.md` and `docs/beta-note.md` as files here; the rehearsal steps for sending feedback, pairing, a widget from USB and a beta-channel update; the timings in §4.
**Type:** Process + docs, with one hardware build. Last brief before the unit ships.
**Depends on:** 03, 05, 06, 07, 08 merged and released; 02 verified on the kiosk; 00 §3.2 step 3 done (consent screen In production, with the production client's JSON ready to go on the card as `data/google-oauth-client.json`, decision 0017); 04 if the service is live.
**Unblocks:** shipping.
**Closes in `TASKS.md`:** the beta sub-item 09.

---

## 1. Goal

Produce the SD card that goes in the box, prove it works in a house we
have never seen, and leave behind the two documents the owner actually
reads. Nothing on the card may come from the reference kiosk's data.

## 2. Decisions locked

| # | Decision | Choice |
|---|---|---|
| 1 | Build method | Fresh Raspberry Pi OS (64-bit, desktop) flashed with Raspberry Pi Imager; **no** Wi-Fi prefilled (the wizard does it); hostname `rootboard`; SSH enabled with the per-unit password from the card; locale and keyboard set to the owner's country; time zone left for the wizard. Then `sudo bash scripts/provision.sh --channel <stable|beta>` from brief 06. Never clone the reference kiosk's card. |
| 2 | What must be absent | `service-account.json`, `.env` weather keys, `calendar.db*`, `data/` (except the default `dashboard.json` the app writes itself and `data/google-oauth-client.json`, which decision 3 requires), `/widgets/`, `.update-backups/`, the reference kiosk's Firefox profile, any journal from the build session (`journalctl --rotate && --vacuum-time=1s` before the final shutdown). **Added 2026-12-15 after the fresh-start simulation:** any saved Wi-Fi profile from the build (`nmcli -t -f NAME,TYPE con show` lists no `802-11-wireless` line; build on Ethernet), the shell history, `~/.npm` and `~/.cache`, and any app log in the home folder. Two corrections to the list above: the server creates `calendar.db*` every time it starts, so those files are deleted after the last health check; and the app does not write `dashboard.json` at start, so an armed card has no `data/config/` at all (the file first appears when the wizard saves something). A `scripts/image-check.sh` asserts each of these and prints a signed-off list; brief 06's provision script gains this as `--final-check`. |
| 3 | What must be present | Current release on the chosen channel built and health-checked; polkit rule; wifi-selfheal timer; persistent journald; power-save off; Firefox zoom prefs and touch `mouseEmulation="no"`; Avahi; the wizard armed (`setup.completedAt` absent); and a shipping release whose `npm audit` was reviewed per `docs/RELEASING.md` (brief 08), with the pending dependency-only release from `TASKS.md` shipped before it. `data/google-oauth-client.json` present and valid (decision 0017: the Google sign-in client ships on the card, never in the repo). |
| 4 | Install guide | Step 10's Firefox rewrite moved to brief 06 on 2026-11-14 (06 builds it from the reference kiosk's files). Here: check the whole guide matches what the image build actually did, that §12's Wi-Fi hardening is described as part of the provision script (brief 06), and that the manual Google Cloud steps sit in an "Advanced" appendix (brief 02). `client/src/pages/setup.tsx` mirrors the result. |
| 5 | Recipient card | One page, printed, in the box. Front: what Rootboard does and does not do (no accounts, no tracking, calendar data stays between the unit and Google), the three things to do (plug in; follow the screen; connect Google), and "Send feedback is in Settings — please use it for everything". Back: the unit's SSH user and password, the name `rootboard.local`, "if the screen says no network…" (including the one-line mesh-router note from `INSTALLATION.md` §12.5), "if the screen is black…", and the line "Your AI agent can read AGENTS.md at <project repo URL> to help with anything else." Source lives at `docs/recipient-card.md` with generic placeholders; the printed copy has the real password written in by hand, never typed into the repo. |
| 6 | Beta agreement | Plain words, half a page, in the box and shown once by the wizard's Welcome step as a "This is a beta" note with Continue: it is a beta; what feedback contains and that it is reviewed by the project; that nothing else leaves the unit; how to turn it off (unplug). No legalese. Text in `docs/beta-note.md`. |
| 7 | Dress rehearsal | Boot the finished card on a Pi in a different room on a different Wi-Fi network (a phone hotspot counts), with only the card in the box as help. Complete the wizard, connect a test Google account, send one feedback item, pair a laptop and read diagnostics, install the template widget from USB, trigger a beta release and watch it update. Time each step; write the times into §4. Any step that needed knowledge not on the card is a bug in this brief or an earlier one. |
| 8 | Spare | Build two cards. One ships, one stays as the fastest recovery path. Both pass `image-check`. |

## 3. Work

1. `scripts/image-check.sh` and the `--final-check` hook. (2026-12-16: `scripts/image-check.sh` written from the first clean-card run and tried on that unit, where it correctly failed on a card in use. It checks decision 2's absent list, the additions of 2026-12-15 (of `~/.cache` it allows the desktop's own font, menu and graphics caches and fails on anything else), that the app and the browser are stopped, and what decision 3 requires that a script can see. The install guide's section "Building a unit for someone else" has the sealing commands it expects. It has not yet been seen to pass on a sealed card. Not in it yet: Avahi, the touch setting, the release channel, the `npm audit` review. The `--final-check` hook waits for the provision script.)
   Planned checks include: `data/` holds nothing but the default
   `dashboard.json` and `data/google-oauth-client.json` (decision 2's
   absent list); that client file parses as a Google "installed" client
   (decision 3, decision 0017); and no `GOCSPX-` string appears anywhere
   on the card outside that file.
2. `INSTALLATION.md` rewrite per decision 4; `setup.tsx` sync; `README.md`
   features list updated for OAuth, wizard, feedback, channels.
3. `docs/recipient-card.md`, `docs/beta-note.md`.
4. Build, check, rehearse, fix, rebuild, check, rehearse again until the
   rehearsal needs nothing off-card.
5. Record the rehearsal in §4 and tick the `TASKS.md` item.

## 4. Rehearsal log (fill in)

| Step | Time | Needed help not on the card? |
|---|---|---|
| Wizard: Wi-Fi | | |
| Wizard: time zone | | |
| Wizard: Google | | |
| Wizard: weather | | |
| Send feedback | | |
| Pair + diagnostics | | |
| Widget from USB | | |
| Beta update | | |

## 5. Docs

Everything in §3.2–3.3, plus `docs/SPEC.md`'s "current as of" stamp and
`docs/decisions/0023-golden-image-from-provision-script.md` (why build
from script, never clone).

## 6. Security review (CLAUDE.md, mandatory)

This brief touches docs that are easy to get wrong: the recipient card
and beta note must contain **no** real names, passwords, hostnames beyond
`rootboard.local`, or network names. Grep the diff for `@`, `192.168.`,
`/home/`, and the owner's details before every push.

## 7. PR tier

**Soft flag** — privacy text (beta note, card) changes. Principle 3 (clear
purpose): the card says plainly what the product does and does not do.
