#!/bin/sh
# Ran on two Raspberry Pi 5 units in December 2026 (the two clean-card
# builds). scripts/kiosk/README.md says what has and has not been proven.
#
# Re-activates Wi-Fi when NetworkManager has given up on it (INSTALLATION.md
# step 12.3 explains the failure). Unlike the script in that step, this one
# needs no connection name: a unit built for someone else has no Wi-Fi saved
# until its owner joins one in the setup wizard. It asks NetworkManager to
# bring the device up with whichever saved network is in range.

DEVICE="wlan0"

# Nothing saved yet (a new unit before the wizard): nothing to heal, say nothing.
if ! nmcli -t -f TYPE connection show | grep -q '^802-11-wireless$'; then
    exit 0
fi

STATE=$(nmcli -t -f DEVICE,STATE device status | awk -F: -v d="$DEVICE" '$1 == d { print $2 }')
case "$STATE" in
    connected*|connecting*) exit 0 ;;
esac

logger -t wifi-selfheal "$DEVICE is '${STATE:-missing}', asking NetworkManager to connect it"
# Diagnostics counts the line "reconnected" (server/services/diagnosticsService.ts).
if nmcli -w 40 device connect "$DEVICE"; then
    logger -t wifi-selfheal "reconnected"
else
    logger -t wifi-selfheal "nmcli device connect failed"
fi
