#!/bin/bash
# Checks that a Rootboard card is ready to hand to someone else: built, set up
# to start by itself, stopped, and holding nothing from the person who built it.
#
# Run it on the unit, as the kiosk's user, after sealing and before the last
# shutdown (INSTALLATION.md, "Building a unit for someone else";
# docs/plans/beta-launch/09-golden-image-and-ship-checklist.md, decisions 2 and 3):
#
#   bash scripts/image-check.sh [--expect-version X.Y.Z]
#
# It only reads. It prints one line per check and exits 1 if any check fails.
# Each line states what should be true; "FAIL" in front means it is not.
# "WARN" lines do not fail the run: they are for the builder to read and decide.

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
EXPECT_VERSION=""
while [ $# -gt 0 ]; do
  case "$1" in
    --expect-version)
      [ $# -ge 2 ] || { echo "--expect-version needs a version, such as 1.9.3" >&2; exit 2; }
      EXPECT_VERSION="$2"; shift 2 ;;
    -h|--help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

# Tools answer in English whatever the unit's language is.
export LC_ALL=C
export PATH="$PATH:/usr/sbin:/sbin"
FAILED=0
ok()   { printf 'ok    %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; FAILED=$((FAILED + 1)); }
warn() { printf 'WARN  %s\n' "$1"; }
# check "<what is true when it passes>" <command that succeeds when it passes>
check() { local what="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$what"; else fail "$what"; fi; }
absent() { [ ! -e "$1" ]; }

cd "$APP_DIR" || { echo "cannot enter $APP_DIR" >&2; exit 2; }
echo "Rootboard image check: $APP_DIR"

echo "-- the app"
VERSION="$(sed -n "s/.*APP_VERSION = '\([^']*\)'.*/\1/p" shared/version.ts 2>/dev/null)"
if [ -n "$EXPECT_VERSION" ]; then
  if [ "$VERSION" = "$EXPECT_VERSION" ]; then ok "version is $VERSION"; else fail "version is '$VERSION', expected $EXPECT_VERSION"; fi
else
  warn "version is '$VERSION' (pass --expect-version to check it)"
fi
check "the app is built (dist/index.js)" test -f dist/index.js
check "dependencies are installed, with the database module" test -f node_modules/better-sqlite3/build/Release/better_sqlite3.node

echo "-- stopped (anything still running writes its files again)"
check "the app's service is stopped" bash -c '! systemctl is-active --quiet rootboard.service'
check "the browser is closed" bash -c '! pgrep -x "firefox|firefox-bin|firefox-esr"'

echo "-- nothing left from the build (brief 09, decision 2)"
check "no calendar database (calendar.db*)" bash -c '! ls calendar.db* >/dev/null 2>&1'
check "no service-account key" absent service-account.json
check "no sideloaded widgets" bash -c '[ ! -d widgets ] || [ -z "$(ls -A widgets)" ]'
check "no update backups" absent .update-backups
check "no weather keys in .env" bash -c '! grep -Eq "^[[:space:]]*WEATHER_" .env 2>/dev/null'
check "no Google sign-in stored (data/google-oauth.json)" absent data/google-oauth.json
EXTRA="$(ls -A data 2>/dev/null | grep -v '^google-oauth-client\.json$')"
if [ -z "$EXTRA" ]; then ok "data/ holds nothing but the sign-in client"; else fail "data/ holds nothing but the sign-in client (also there: $(echo "$EXTRA" | tr '\n' ' '))"; fi
# A missing or failing nmcli must not read as "nothing saved".
if PROFILES="$(nmcli -t -f TYPE connection show 2>/dev/null)"; then
  if echo "$PROFILES" | grep -qx '802-11-wireless'; then fail "no saved Wi-Fi network"; else ok "no saved Wi-Fi network"; fi
else
  fail "no saved Wi-Fi network (could not ask NetworkManager: nmcli failed)"
fi
check "no shell history" bash -c '[ ! -s "$HOME/.bash_history" ]'
check "no npm cache in the home folder" absent "$HOME/.npm"
check "no browser profile (Firefox makes a fresh one on first start)" bash -c '[ ! -d "$HOME/.config/mozilla" ] && [ ! -d "$HOME/.mozilla" ]'
# The desktop keeps its own font, menu and graphics caches there; anything else is the build's.
CACHED="$(ls -A "$HOME/.cache" 2>/dev/null | grep -Ev '^(fontconfig|menus|mesa_shader_cache.*)$')"
if [ -z "$CACHED" ]; then ok "nothing of the build's in ~/.cache"; else fail "nothing of the build's in ~/.cache (found: $(echo "$CACHED" | tr '\n' ' '))"; fi
check "no app log files in the home folder" bash -c '! ls "$HOME"/*.log >/dev/null 2>&1'
# The sign-in client's secret must be in one place only. A real secret is the
# prefix plus 20 or more characters; the bare prefix is named in this repo's own docs.
CLIENT_FILE="$APP_DIR/data/google-oauth-client.json"
LEAKS="$(grep -rIlE --exclude-dir=node_modules --exclude-dir=.git 'GOCSPX-[A-Za-z0-9_-]{20,}' "$HOME" 2>/dev/null | grep -vxF "$CLIENT_FILE" | head -3)"
if [ -z "$LEAKS" ]; then ok "the sign-in client's secret is in no other file in the home folder"; else fail "the sign-in client's secret is in no other file (found in: $(echo "$LEAKS" | tr '\n' ' '))"; fi

echo "-- ready for its owner (brief 09, decision 3)"
check "the setup wizard is armed (no data/config/dashboard.json)" absent data/config/dashboard.json
if [ -f data/google-oauth-client.json ]; then
  check "the Google sign-in client is a Desktop client file" node -e '
    const c = JSON.parse(require("fs").readFileSync("data/google-oauth-client.json", "utf8")).installed;
    if (!/\.apps\.googleusercontent\.com$/.test(c.client_id) || !c.client_secret) process.exit(1);'
  check "the sign-in client is readable only by its owner (mode 600)" bash -c '[ "$(stat -c %a data/google-oauth-client.json)" = "600" ]'
else
  fail "the Google sign-in client is on the card (data/google-oauth-client.json)"
fi
check "Wi-Fi is switched on" bash -c '[ "$(nmcli radio wifi 2>/dev/null)" = "enabled" ]'
check "a Wi-Fi country is set" bash -c 'iw reg get 2>/dev/null | grep -Eq "^country [A-Z]{2}:" && ! iw reg get | grep -q "^country 00:"'
check "the app's service starts at boot (rootboard.service)" systemctl is-enabled rootboard.service
# The way back from Google's pages: the service names a script, and the script can be run.
RETURN_COMMAND="$(systemctl show rootboard.service -p Environment --value 2>/dev/null | tr ' ' '\n' | sed -n 's/^ROOTBOARD_RETURN_COMMAND=//p')"
if [ -n "$RETURN_COMMAND" ] && [ -x "$RETURN_COMMAND" ]; then
  ok "the service names the way back from Google, and it is executable"
else
  fail "the service names the way back from Google, and it is executable (ROOTBOARD_RETURN_COMMAND='$RETURN_COMMAND')"
fi
check "Firefox opens at login (autostart entry)" test -f "$HOME/.config/autostart/rootboard-kiosk.desktop"
check "Firefox is installed" command -v firefox
check "Firefox kiosk settings are installed" test -f /usr/lib/firefox/browser/defaults/preferences/rootboard.js
check "Firefox policies are installed" test -f /etc/firefox/policies/policies.json
# The rules folder is closed to ordinary users, so this one needs sudo to look.
if sudo -n true 2>/dev/null; then
  check "the polkit rule is installed" sudo -n test -f /etc/polkit-1/rules.d/50-rootboard-network.rules
  # An older copy of the rule lacks these, and an app update never replaces it.
  check "the polkit rule lets Settings restart the unit and turn it off" sudo -n sh -c 'grep -q "\"org.freedesktop.login1.power-off\"" "$1" && grep -q "\"org.freedesktop.login1.reboot\"" "$1"' sh /etc/polkit-1/rules.d/50-rootboard-network.rules
else
  warn "could not look for the polkit rule (needs sudo): check /etc/polkit-1/rules.d/50-rootboard-network.rules by hand"
fi
# Asked of the group list on disk, so it is right before the next login too.
check "this user is in the rootboard-system group" bash -c 'id -nG "$(id -un)" | tr " " "\n" | grep -qx rootboard-system'
check "the Wi-Fi watchdog timer is on" systemctl is-enabled wifi-selfheal.timer
check "the journal is kept across reboots" test -f /etc/systemd/journald.conf.d/zz-persistent.conf
check "Wi-Fi power saving is off for every connection" test -f /etc/NetworkManager/conf.d/wifi-powersave-off.conf

echo "-- for the builder to read"
KEYS="$(grep -cv '^[[:space:]]*\(#\|$\)' "$HOME/.ssh/authorized_keys" 2>/dev/null || true)"
if [ "${KEYS:-0}" -gt 0 ]; then warn "$KEYS SSH key(s) in ~/.ssh/authorized_keys can still log in to this unit"; else ok "no SSH keys left on the unit"; fi
warn "a login shell writes its history when it closes: run 'unset HISTFILE' in yours before you log out"
warn "empty the system journal last: sudo journalctl --rotate && sudo journalctl --vacuum-time=1s"

echo
if [ "$FAILED" -eq 0 ]; then echo "PASSED: every check is ok."; exit 0; fi
echo "FAILED: $FAILED check(s). Fix them and run this again."
exit 1
