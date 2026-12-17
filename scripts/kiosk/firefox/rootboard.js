// Rootboard kiosk: Firefox defaults for every profile on the unit.
// Install as /usr/lib/firefox/browser/defaults/preferences/rootboard.js
// (INSTALLATION.md step 10). Because these are defaults, they apply to a
// profile Firefox has not created yet, so no user.js is needed.

// No zoom of any kind: the layout is sized to the screen (decision 0013).
pref("apz.allow_zooming", false);            // touch pinch zoom
pref("apz.allow_double_tap_zooming", false); // double-tap zoom
pref("zoom.minPercent", 100);                // clamp Ctrl +/- and Ctrl+wheel
pref("zoom.maxPercent", 100);
pref("browser.gesture.pinch.in", "");        // trackpad pinch commands
pref("browser.gesture.pinch.out", "");
pref("browser.gesture.pinch.in.shift", "");
pref("browser.gesture.pinch.out.shift", "");

// Keep the disk cache small on an SD card. The first line turns off automatic
// sizing; Firefox ignores the second while automatic sizing is on.
pref("browser.cache.disk.smart_size.enabled", false);
pref("browser.cache.disk.capacity", 102400); // KB: 100 MB

// After a power cut, open the kiosk page, not a "restore session" prompt.
pref("browser.sessionstore.resume_from_crash", false);
