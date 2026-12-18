#!/bin/bash
# Ran on two Raspberry Pi 5 units in December 2026 (the two clean-card
# builds). scripts/kiosk/README.md says what has and has not been proven.
#
# Starts the kiosk browser once the app answers. Run from the desktop
# session's autostart (labwc), as the desktop user. It waits for the app
# instead of sleeping a fixed time, so a slow boot never shows Firefox's
# "Unable to connect" page.

URL="http://localhost:5000"
WAIT_SECONDS=120

for _ in $(seq 1 "$WAIT_SECONDS"); do
    if curl -fs "$URL/api/version" > /dev/null 2>&1; then
        exec firefox --kiosk "$URL"
    fi
    sleep 1
done

# The app never answered. Open the page anyway, so the screen shows the
# browser's own error and not an empty desktop; the journal says why
# (journalctl -u rootboard).
echo "start-firefox: the app did not answer on $URL within ${WAIT_SECONDS}s" >&2
exec firefox --kiosk "$URL"
