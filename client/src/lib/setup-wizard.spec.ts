import { describe, expect, test } from "vitest";
import { defaultDashboardConfig } from "@shared/dashboard-config";
import {
  BOOT_NETWORK_GRACE_SECONDS,
  BOOT_NETWORK_SETTLE_SECONDS,
  BOOT_WINDOW_SECONDS,
  bootNetworkDecision,
  canContinueWithoutNetwork,
  canSkip,
  connectFailureSentence,
  defaultTimezone,
  EVERYDAY_TIMEZONE_NAMES,
  everydayTimezoneName,
  filterTimezones,
  formatTimeIn,
  googleStepState,
  isNetworkInUse,
  isWifiSwitchedOff,
  isNorthAmericaOrEuropeTimezone,
  offeredTimezones,
  manualSetupLeaveSentence,
  manualSetupOutcome,
  isOpenedFromSettings,
  needsFirstRun,
  recordsCompletion,
  signalBars,
  startingStep,
  stepsFor,
  TIMEZONE_ABBREVIATIONS,
} from "./setup-wizard";
import { isPlausibleWifiPassword } from "@shared/system-network";

describe("steps", () => {
  test("first run and run-again go through every step in order", () => {
    const all = ["welcome", "network", "timezone", "google", "weather", "done"];
    expect(stepsFor("first-run")).toEqual(all);
    expect(stepsFor("rerun")).toEqual(all);
  });

  test("a boot with no network shows the Network step only", () => {
    expect(stepsFor("network-only")).toEqual(["network"]);
  });

  test("Settings' direct entries open one step", () => {
    expect(stepsFor("network")).toEqual(["network"]);
    expect(stepsFor("timezone")).toEqual(["timezone"]);
  });

  test("every step but Network can be skipped", () => {
    expect(canSkip("network")).toBe(false);
    expect(canSkip("timezone")).toBe(true);
    expect(canSkip("google")).toBe(true);
    expect(canSkip("weather")).toBe(true);
  });

  test("Continue without network: the boot-time Network screen only, never first run", () => {
    expect(canContinueWithoutNetwork("network-only")).toBe(true);
    expect(canContinueWithoutNetwork("first-run")).toBe(false);
    expect(canContinueWithoutNetwork("rerun")).toBe(false);
    expect(canContinueWithoutNetwork("network")).toBe(false);
    expect(canContinueWithoutNetwork("timezone")).toBe(false);
    // …and leaving it never records setup as complete (nothing to undo).
    expect(recordsCompletion("network-only")).toBe(false);
  });

  test("only the full runs record completion; only Settings' entries overlay the dashboard", () => {
    expect(recordsCompletion("first-run")).toBe(true);
    expect(recordsCompletion("rerun")).toBe(true);
    expect(recordsCompletion("network-only")).toBe(false);
    expect(isOpenedFromSettings("first-run")).toBe(false);
    expect(isOpenedFromSettings("network-only")).toBe(false);
    expect(isOpenedFromSettings("rerun")).toBe(true);
  });

  test("the wizard runs until a completion record exists", () => {
    expect(needsFirstRun(defaultDashboardConfig())).toBe(true);
    expect(needsFirstRun({ ...defaultDashboardConfig(), setup: { completedAt: "2026-11-14T20:00:00.000Z", version: 1 } })).toBe(false);
  });
});

describe("boot network check", () => {
  const status = (connected: boolean, uptimeSeconds: number, managed = true) => ({ managed, connected, uptimeSeconds });

  test("connected at any point passes", () => {
    expect(bootNetworkDecision(status(true, 10), 10)).toBe("online");
  });

  test("waits out the grace period for a slow router, then opens the Network step", () => {
    expect(bootNetworkDecision(status(false, 40), 40)).toBe("wait");
    expect(bootNetworkDecision(status(false, BOOT_NETWORK_GRACE_SECONDS - 1), 40)).toBe("wait");
    expect(bootNetworkDecision(status(false, BOOT_NETWORK_GRACE_SECONDS), 40)).toBe("offline");
  });

  test("with no saved Wi-Fi and no cable there is nothing to wait for: the Network step opens once NetworkManager has settled", () => {
    const nothingSaved = (uptimeSeconds: number) => ({ ...status(false, uptimeSeconds), mayConnectByItself: false });
    expect(bootNetworkDecision(nothingSaved(BOOT_NETWORK_SETTLE_SECONDS - 1), 20)).toBe("wait");
    expect(bootNetworkDecision(nothingSaved(BOOT_NETWORK_SETTLE_SECONDS), 20)).toBe("offline");
    // A saved network (or an unknown answer) still gets the full grace.
    expect(bootNetworkDecision({ ...status(false, BOOT_NETWORK_SETTLE_SECONDS), mayConnectByItself: true }, 20)).toBe("wait");
    expect(bootNetworkDecision(status(false, BOOT_NETWORK_SETTLE_SECONDS), 20)).toBe("wait");
  });

  test("a page loaded well after boot never opens the wizard for a drop", () => {
    expect(bootNetworkDecision(status(false, 86_400), 86_400)).toBe("not-applicable");
    expect(bootNetworkDecision(status(false, BOOT_WINDOW_SECONDS + 1), BOOT_WINDOW_SECONDS + 1)).toBe("not-applicable");
  });

  test("no NetworkManager, or a failed status read, never blocks the dashboard", () => {
    expect(bootNetworkDecision(status(false, 100, false), 100)).toBe("not-applicable");
    expect(bootNetworkDecision(null, null)).toBe("not-applicable");
  });
});

describe("failure copy", () => {
  test("one plain sentence per reason", () => {
    expect(connectFailureSentence("bad-password")).toBe("That password didn't work.");
    expect(connectFailureSentence("not-found")).toBe("Rootboard can't see that network from here.");
    expect(connectFailureSentence("something new")).toBe("Rootboard couldn't join that network.");
  });

  test("password length is checked before asking nmcli", () => {
    expect(isPlausibleWifiPassword("", false)).toBe(true);
    expect(isPlausibleWifiPassword("leftover", false)).toBe(false);
    expect(isPlausibleWifiPassword("short", true)).toBe(false);
    expect(isPlausibleWifiPassword("eightchr", true)).toBe(true);
    expect(isPlausibleWifiPassword("a".repeat(64), true)).toBe(true);
    expect(isPlausibleWifiPassword("z".repeat(64), true)).toBe(false);
  });
});

describe("Wi-Fi step: Wi-Fi switched off", () => {
  test("off only when the unit has Wi-Fi and the status says its switch is off", () => {
    expect(isWifiSwitchedOff({ hasWifiDevice: true, wifiEnabled: false })).toBe(true);
    expect(isWifiSwitchedOff({ hasWifiDevice: true, wifiEnabled: true })).toBe(false);
    // No Wi-Fi hardware is a different message ("plug in a cable"), and an older or unsure answer is not "off".
    expect(isWifiSwitchedOff({ hasWifiDevice: false, wifiEnabled: false })).toBe(false);
    expect(isWifiSwitchedOff({ hasWifiDevice: true })).toBe(false);
  });
});

describe("Wi-Fi step: which listed network is in use", () => {
  const home = { ssid: "ExampleHome", inUse: true };
  const other = { ssid: "Other", inUse: false };
  const wifi = (name: string) => ({ connected: true, connection: { type: "wifi", name } });

  test("the live status wins over a mark from an older scan", () => {
    // Scanned while on ExampleHome, then joined Other.
    expect(isNetworkInUse(home, wifi("Other"))).toBe(false);
    expect(isNetworkInUse(other, wifi("Other"))).toBe(true);
  });

  test("nothing is in use once the link has dropped", () => {
    expect(isNetworkInUse(home, { connected: false, connection: null })).toBe(false);
  });

  test("on a cable the status says nothing about Wi-Fi, so the scan's mark stands", () => {
    const wired = { connected: true, connection: { type: "ethernet", name: "Wired connection 1" } };
    expect(isNetworkInUse(home, wired)).toBe(true);
    expect(isNetworkInUse(other, wired)).toBe(false);
  });
});

describe("time zone", () => {
  const zones = ["America/Chicago", "America/New_York", "Europe/London", "UTC"];

  test("starts on the system's zone, then the browser's", () => {
    expect(defaultTimezone(zones, "Mars/Base", "Europe/London")).toBe("Europe/London");
    expect(defaultTimezone(zones, "America/Chicago", null)).toBe("America/Chicago");
    expect(defaultTimezone(zones, "America/Chicago", "Mars/Base")).toBe("America/Chicago");
    expect(defaultTimezone(zones, undefined, null)).toBe("America/Chicago");
    expect(defaultTimezone([], undefined, null)).toBeNull();
  });

  test("reopened after a change, it starts on the new zone, not the one the browser still reports", () => {
    // The system was just set to New York; the browser started in London and still says so.
    expect(defaultTimezone(zones, "Europe/London", "America/New_York")).toBe("America/New_York");
  });

  test("by default only North America and Europe are offered", () => {
    const all = ["Africa/Cairo", "America/Los_Angeles", "America/Sao_Paulo", "Asia/Tokyo", "Atlantic/Reykjavik", "Europe/Paris", "Pacific/Honolulu", "Pacific/Pitcairn", "UTC"];
    expect(offeredTimezones(all, false).sort()).toEqual(["America/Los_Angeles", "Atlantic/Reykjavik", "Europe/Paris", "Pacific/Honolulu"]);
  });

  test("the zone the unit is on stays listed even when it is somewhere else", () => {
    const all = ["America/Chicago", "Asia/Tokyo", "Europe/London"];
    expect(offeredTimezones(all, false, ["Asia/Tokyo", null]).sort()).toEqual(["America/Chicago", "Asia/Tokyo", "Europe/London"]);
  });

  test("with no search typed, the unit's own zone is in the rows shown, then the zones most people want", () => {
    // 60 obscure zones sort ahead of everything; the step shows the first 40 rows.
    const obscure = Array.from({ length: 60 }, (_, i) => `Europe/Aaa${String(i).padStart(2, "0")}`);
    const all = [...obscure, "America/Chicago", "Asia/Tokyo", "Europe/London"];
    const shown = filterTimezones(offeredTimezones(all, false, ["Asia/Tokyo"]), "");
    expect(shown[0]).toBe("Asia/Tokyo");
    expect(shown.slice(1, 3)).toEqual(["America/Chicago", "Europe/London"]);
    expect(shown).toHaveLength(40);
  });

  test("every zone is still reachable with show-all", () => {
    const all = ["Africa/Cairo", "America/Chicago", "Asia/Tokyo"];
    expect(offeredTimezones(all, true).sort()).toEqual(all);
  });

  test("the four mainland US zones, Alaska, Hawaii, Canada and Mexico count as nearby; South America does not", () => {
    for (const z of ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "America/Toronto", "America/Mexico_City"]) {
      expect(isNorthAmericaOrEuropeTimezone(z), z).toBe(true);
    }
    for (const z of ["America/Sao_Paulo", "America/Argentina/Buenos_Aires", "Pacific/Pitcairn", "Asia/Kolkata", "UTC"]) {
      expect(isNorthAmericaOrEuropeTimezone(z), z).toBe(false);
    }
  });

  test("a time name is only given to a zone that keeps that clock all year round", () => {
    // Offsets in minutes, January and July, read from the runtime's own tz data.
    const offset = (zone: string, month: number) => {
      const at = new Date(Date.UTC(2027, month, 15, 12));
      const local = new Date(at.toLocaleString("en-US", { timeZone: zone }));
      const utc = new Date(at.toLocaleString("en-US", { timeZone: "UTC" }));
      return (local.getTime() - utc.getTime()) / 60_000;
    };
    const sameClock = (a: string, b: string) => offset(a, 0) === offset(b, 0) && offset(a, 6) === offset(b, 6);
    // Mountain is left out on purpose: Arizona is Mountain Time without daylight saving, and its label says so.
    const reference: Record<string, string> = { Eastern: "America/New_York", Central: "America/Chicago", Pacific: "America/Los_Angeles" };
    for (const [zone, name] of Object.entries(EVERYDAY_TIMEZONE_NAMES)) {
      const word = Object.keys(reference).find((w) => name.startsWith(`${w} Time`));
      if (word) expect(sameClock(zone, reference[word]), `${zone} is labelled ${name}`).toBe(true);
    }
  });

  test("search finds a zone by its abbreviation, ahead of names that merely contain it", () => {
    const zones = ["America/Chicago", "America/Los_Angeles", "America/New_York", "Europe/Berlin", "Europe/Bucharest", "Europe/Budapest", "Europe/London", "Europe/Paris"];
    expect(filterTimezones(zones, "pst")).toEqual(["America/Los_Angeles"]);
    expect(filterTimezones(zones, "PDT")).toEqual(["America/Los_Angeles"]);
    expect(filterTimezones(zones, "ct")).toEqual(["America/Chicago"]);
    expect(filterTimezones(zones, "cet")).toEqual(["Europe/Berlin", "Europe/Paris"]);
    expect(filterTimezones(zones, "gmt")).toEqual(["Europe/London"]);
    // "est" is inside Bucharest and Budapest; Eastern comes first.
    expect(filterTimezones(zones, "est")).toEqual(["America/New_York", "Europe/Bucharest", "Europe/Budapest"]);
  });

  test("every abbreviation is one the runtime's tz data uses for that zone", () => {
    const names = (zone: string) => {
      const found = new Set<string>();
      for (const locale of ["en-US", "en-GB", "en-CA"]) {
        for (const style of ["short", "shortGeneric"] as const) {
          for (const month of [0, 6]) {
            const parts = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: style }).formatToParts(new Date(Date.UTC(2027, month, 15, 12)));
            found.add(parts.find((p) => p.type === "timeZoneName")?.value ?? "");
          }
        }
      }
      return found;
    };
    for (const [zone, listed] of Object.entries(TIMEZONE_ABBREVIATIONS)) {
      expect(isNorthAmericaOrEuropeTimezone(zone), zone).toBe(true);
      const real = names(zone);
      for (const abbreviation of listed.split(" ")) expect(real.has(abbreviation), `${zone}: ${abbreviation}`).toBe(true);
    }
  });

  test("search finds a zone by what people call it", () => {
    const nearby = ["America/Chicago", "America/Denver", "America/Los_Angeles", "America/New_York", "Europe/London", "Pacific/Honolulu"];
    expect(filterTimezones(nearby, "pacific")).toEqual(["America/Los_Angeles", "Pacific/Honolulu"]);
    expect(filterTimezones(nearby, "eastern")).toEqual(["America/New_York"]);
    expect(filterTimezones(nearby, "central time")).toEqual(["America/Chicago"]);
    expect(filterTimezones(nearby, "mountain")).toEqual(["America/Denver"]);
    expect(filterTimezones(nearby, "hawaii")).toEqual(["Pacific/Honolulu"]);
    expect(filterTimezones(nearby, "uk")).toEqual(["Europe/London"]);
  });

  test("everyday names exist only for nearby zones the runtime knows", () => {
    expect(everydayTimezoneName("America/Los_Angeles")).toBe("Pacific Time");
    expect(everydayTimezoneName("Asia/Tokyo")).toBeNull();
    expect(Object.keys(EVERYDAY_TIMEZONE_NAMES).length).toBeGreaterThan(30);
    for (const zone of Object.keys(EVERYDAY_TIMEZONE_NAMES)) {
      expect(isNorthAmericaOrEuropeTimezone(zone), zone).toBe(true);
      expect(() => new Intl.DateTimeFormat("en-US", { timeZone: zone })).not.toThrow();
    }
  });

  test("search ignores case and treats spaces as _ or /", () => {
    expect(filterTimezones(zones, "new york")).toEqual(["America/New_York"]);
    expect(filterTimezones(zones, "AMERICA")).toEqual(["America/Chicago", "America/New_York"]);
    expect(filterTimezones(zones, "")).toEqual(zones);
    expect(filterTimezones(zones, "", 2)).toEqual(zones.slice(0, 2));
  });

  test("shows the time in the chosen zone", () => {
    const noonUtc = new Date("2026-11-14T12:00:00Z");
    expect(formatTimeIn("UTC", noonUtc, "en-US")).toBe("12:00 PM");
    expect(formatTimeIn("America/Chicago", noonUtc, "en-US")).toBe("6:00 AM");
  });

  test("signal bars", () => {
    expect([0, 10, 30, 60, 90].map(signalBars)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("Google step (brief 03 session 2)", () => {
  test("the return from Google resumes a first run at the Google step", () => {
    expect(startingStep("?google=connected", "first-run")).toBe("google");
    expect(startingStep("?google=failed&reason=denied", "first-run")).toBe("google");
  });

  test("without the parameter, or outside a first run, the wizard starts at its first step", () => {
    expect(startingStep("", "first-run")).toBe("welcome");
    expect(startingStep("?google=other", "first-run")).toBe("welcome");
    expect(startingStep("?google=connected", "rerun")).toBe("welcome");
    expect(startingStep("?google=connected", "network-only")).toBe("network");
    expect(startingStep("?google=connected", "timezone")).toBe("timezone");
  });

  test("connected in either mode", () => {
    expect(googleStepState({ authenticated: true, mode: "oauth", oauthClient: "configured" })).toBe("connected");
    expect(googleStepState({ authenticated: true, mode: "service-account", oauthClient: "missing" })).toBe("connected");
    expect(googleStepState({ authenticated: true, oauthClient: "configured" })).toBe("connected");
    // A service-account kiosk usually has no sign-in client: still connected.
    expect(googleStepState({ authenticated: true, oauthClient: "missing" })).toBe("connected");
  });

  test("not connected: the client file decides between the button and what to do", () => {
    expect(googleStepState({ authenticated: false, oauthClient: "missing" })).toBe("needs-client");
    expect(googleStepState({ authenticated: false, oauthClient: "invalid" })).toBe("needs-client");
    expect(googleStepState({ authenticated: false, oauthClient: "configured" })).toBe("connect");
    expect(googleStepState({ authenticated: false })).toBe("connect");
    expect(googleStepState(undefined)).toBe("connect");
  });

  test("the warning promises a return at the next start only on a first run", () => {
    expect(manualSetupLeaveSentence("first-run")).toMatch(/opens again the next time Rootboard starts/);
    expect(manualSetupLeaveSentence("rerun")).toBe("Choosing this closes the setup wizard.");
  });

  test("manual setup: Back changes nothing; Continue leaves without recording completion", () => {
    expect(manualSetupOutcome("back")).toEqual({ closeWizard: false, recordCompletion: false, openServiceAccountSteps: false });
    expect(manualSetupOutcome("continue")).toEqual({ closeWizard: true, recordCompletion: false, openServiceAccountSteps: true });
  });
});

describe("service-account steps store", () => {
  test("holds whether the steps are open, for both React roots", async () => {
    const { isServiceAccountStepsOpen, setServiceAccountStepsOpen } = await import("./service-account-steps");
    expect(isServiceAccountStepsOpen()).toBe(false);
    setServiceAccountStepsOpen(true);
    expect(isServiceAccountStepsOpen()).toBe(true);
    setServiceAccountStepsOpen(false);
    expect(isServiceAccountStepsOpen()).toBe(false);
  });
});
