#!/bin/bash
# Brings the kiosk's Firefox back to Rootboard.
#
# The app runs this when a Google sign-in has not come back in time (the
# service sets ROOTBOARD_RETURN_COMMAND to this file; see
# server/services/kioskReturn.ts). Google's own pages have no link home, and a
# kiosk has no address bar. Asking the Firefox that is already running to open
# a page makes it show that page in its kiosk window.
#
# It runs from the app's service, not from the desktop session, so it fills in
# the session's addresses itself.

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-0}"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"

# The app shows why: "?google=failed&reason=no-return" (client/src/lib/google-sign-in.ts).
exec timeout 20 firefox "http://localhost:5000/?google=failed&reason=no-return"
