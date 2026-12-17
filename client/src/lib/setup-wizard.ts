/**
 * First-run setup wizard (beta-launch brief 03): which steps run, when the
 * wizard opens at boot, and the failure sentences. Pure, so it is
 * unit-tested without a renderer; pages/setup-wizard.tsx is the UI.
 */

import type { DashboardConfig } from "@shared/dashboard-config";
import type { GoogleAuthStatus } from "./google-sign-in";

export type SetupStepId = "welcome" | "network" | "timezone" | "google" | "weather" | "done";

/**
 * - `first-run`: no completion record in dashboard.json — every step.
 * - `network-only`: set up before, but booted with no network — the Network
 *   step alone, back to the dashboard once a connection is up.
 * - `rerun`: Settings → System → Run setup again — every step, current
 *   values pre-filled, nothing changed until confirmed.
 * - `network` / `timezone`: Settings' direct entries — that one step.
 */
export type SetupMode = "first-run" | "network-only" | "rerun" | "network" | "timezone";

const ALL_STEPS: readonly SetupStepId[] = ["welcome", "network", "timezone", "google", "weather", "done"];

export function stepsFor(mode: SetupMode): readonly SetupStepId[] {
  switch (mode) {
    case "first-run":
    case "rerun":
      return ALL_STEPS;
    case "network-only":
    case "network":
      return ["network"];
    case "timezone":
      return ["timezone"];
  }
}

/** Whether finishing this mode records `setup.completedAt`. */
export function recordsCompletion(mode: SetupMode): boolean {
  return mode === "first-run" || mode === "rerun";
}

/** Opened from Settings over a running dashboard (it can be closed at any
 *  time) rather than in place of it at boot. */
export function isOpenedFromSettings(mode: SetupMode): boolean {
  return mode === "rerun" || mode === "network" || mode === "timezone";
}

/** Every step but Network can be skipped (decision 2); Welcome and Done
 *  only move on. */
export function canSkip(step: SetupStepId): boolean {
  return step === "timezone" || step === "google" || step === "weather";
}

/**
 * "Continue without network" (founder 2026-11-16): only on the boot-time
 * Network screen, where the unit was set up before and its dashboard works
 * offline. The first-run Network step stays required (brief 03 decision 2),
 * and from Settings the Close button already leads back.
 */
export function canContinueWithoutNetwork(mode: SetupMode): boolean {
  return mode === "network-only";
}

/** The run condition's config half: no completion record → the full wizard. */
export function needsFirstRun(config: DashboardConfig): boolean {
  return !config.setup?.completedAt;
}

// --- Google step (brief 03 session 2) --------------------------------------------

/**
 * Where the wizard opens. Google's callback reloads the app at
 * `/?google=connected` (or `?google=failed&reason=`), and with no completion
 * record every page load is `first-run`, so without this rule the owner would
 * be sent back to Welcome to redo Wi-Fi and time zone. In `first-run` the
 * return resumes at the Google step, which then shows the result (connected
 * and Continue, or the panel again after the failure toast). Every other mode
 * starts at its first step: a `rerun` from Settings is not open after the
 * reload (it lands on the dashboard, where Settings → Google shows the result).
 *
 * @param search `window.location.search` as the page loaded, before the shell
 *   takes the callback's parameters off the URL
 */
export function startingStep(search: string, mode: SetupMode): SetupStepId {
  const steps = stepsFor(mode);
  const google = new URLSearchParams(search).get("google");
  if (mode === "first-run" && (google === "connected" || google === "failed")) return "google";
  return steps[0];
}

export type GoogleStepState = "connected" | "needs-client" | "connect";

/** The slice of the auth status (`GET /api/calendar/auth-status`) the step reads. */
export type GoogleStatusLike = Pick<GoogleAuthStatus, "authenticated" | "mode" | "oauthClient">;

/**
 * What the Google step shows. Connected in either mode (Google sign-in or a
 * service-account key file, brief 02 decision 6); otherwise the connect
 * panel, which says what to do when this unit has no usable sign-in client.
 * An unknown status (still loading) shows the panel's button.
 */
export function googleStepState(status: GoogleStatusLike | undefined): GoogleStepState {
  if (status?.authenticated) return "connected";
  if (status?.oauthClient === "missing" || status?.oauthClient === "invalid") return "needs-client";
  return "connect";
}

export type ManualSetupChoice = "back" | "continue";

export interface ManualSetupOutcome {
  /** The wizard closes (true) or stays on the Google step unchanged (false). */
  closeWizard: boolean;
  /** Whether `setup.completedAt` is written. Never for the manual path: the
   *  wizard returns on the next boot and finds Google connected once the key
   *  file is in place. */
  recordCompletion: boolean;
  /** The auth dialog opens on its Advanced (service-account) tab. */
  openServiceAccountSteps: boolean;
}

/**
 * The manual-setup warning's last sentence. Only a first run has no
 * completion record, so only there does the wizard open again at the next
 * start; from Settings (`rerun`) it simply closes.
 */
export function manualSetupLeaveSentence(mode: SetupMode): string {
  return mode === "first-run"
    ? "Choosing this leaves the setup wizard; it opens again the next time Rootboard starts, so you can finish it once the key file is in place."
    : "Choosing this closes the setup wizard.";
}

/** The "Set up manually (self-hosting)" warning's two buttons (founder
 *  2026-11-24). The shell applies every field (app-shell.tsx). */
export function manualSetupOutcome(choice: ManualSetupChoice): ManualSetupOutcome {
  if (choice === "continue") return { closeWizard: true, recordCompletion: false, openServiceAccountSteps: true };
  return { closeWizard: false, recordCompletion: false, openServiceAccountSteps: false };
}

// --- Boot-time network condition ----------------------------------------------

/**
 * NetworkManager gets this long after the OS boots to bring a saved
 * connection up before the wizard opens on the Network step. A reconnect
 * after an access-point drop took 45–70 s on the reference kiosk.
 */
export const BOOT_NETWORK_GRACE_SECONDS = 90;

/**
 * A page loaded later than this after the OS booted is not a boot (a reload
 * after an update, someone pressing F5): a network drop then never opens the
 * wizard — the wifi-selfheal timer and the app's offline handling cover it.
 */
export const BOOT_WINDOW_SECONDS = 300;

/**
 * The shorter wait when nothing can come up by itself (no saved Wi-Fi, no
 * cable plugged in): long enough for NetworkManager to finish starting, and no longer.
 * Waiting the full grace there showed "Connecting to the network…" for a
 * minute and a half on a unit that had no network to connect to.
 */
export const BOOT_NETWORK_SETTLE_SECONDS = 30;

/** How often the boot check re-asks while it waits out the grace period. */
export const BOOT_POLL_MS = 5_000;

export interface NetworkStatusLike {
  managed: boolean;
  connected: boolean;
  uptimeSeconds: number;
  /** False only when the server knows no connection can come up by itself. */
  mayConnectByItself?: boolean;
}

export type BootNetworkDecision = "wait" | "online" | "offline" | "not-applicable";

/**
 * @param status the latest /api/system/network/status, or null if it failed
 * @param firstUptimeSeconds the uptime in the first status this page saw
 */
export function bootNetworkDecision(status: NetworkStatusLike | null, firstUptimeSeconds: number | null): BootNetworkDecision {
  // A failed status read must never hold the dashboard hostage.
  if (!status || !status.managed) return "not-applicable";
  if (status.connected) return "online";
  if (firstUptimeSeconds === null || firstUptimeSeconds > BOOT_WINDOW_SECONDS) return "not-applicable";
  const waitSeconds = status.mayConnectByItself === false ? BOOT_NETWORK_SETTLE_SECONDS : BOOT_NETWORK_GRACE_SECONDS;
  if (status.uptimeSeconds < waitSeconds) return "wait";
  return "offline";
}

// --- Failure copy (decision 9: one plain sentence and a Retry) --------------------

export const FAILURE_COPY = {
  badPassword: "That password didn't work.",
  notFound: "Rootboard can't see that network from here.",
  noInternet: "Connected to Wi-Fi, but the internet isn't reachable yet.",
  timeout: "The network didn't answer in time.",
  failed: "Rootboard couldn't join that network.",
  scan: "Rootboard couldn't look for networks.",
  wifiOff: "Wi-Fi is switched off on this Rootboard, so it can't look for networks.",
  timezone: "Rootboard couldn't change the time zone.",
  server: "Rootboard's own server didn't answer.",
} as const;

export function connectFailureSentence(reason: string | undefined): string {
  switch (reason) {
    case "bad-password":
      return FAILURE_COPY.badPassword;
    case "not-found":
      return FAILURE_COPY.notFound;
    case "timeout":
      return FAILURE_COPY.timeout;
    default:
      return FAILURE_COPY.failed;
  }
}

// --- Wi-Fi step -----------------------------------------------------------------

/**
 * The unit has Wi-Fi hardware but its Wi-Fi switch is off. The wizard cannot
 * turn it on (the app has no permission to), so it says so plainly: a scan
 * in this state comes back empty, and "No networks found nearby" in a house
 * full of networks sends the owner looking for the wrong fault.
 */
export function isWifiSwitchedOff(status: { hasWifiDevice: boolean; wifiEnabled?: boolean }): boolean {
  return status.hasWifiDevice && status.wifiEnabled === false;
}

/**
 * The Wi-Fi password starts hidden, as password fields do, with a "Show
 * password" tick beside it: on the on-screen keyboard a slip is invisible
 * otherwise, and each wrong guess costs a whole join attempt. Flip this to
 * start with the password shown.
 */
export const SHOW_WIFI_PASSWORD_BY_DEFAULT = false;

/**
 * Whether a row of the scan list is the network in use right now. The scan's
 * own mark is only as fresh as the last scan, and a join (or a failed one,
 * which drops the old link) happens after it; so the live status decides
 * whenever it has an answer. With a cable in, the status names the wired
 * link and says nothing about Wi-Fi, and the scan's mark is all there is.
 */
export function isNetworkInUse(
  network: { ssid: string; inUse: boolean },
  status: { connected: boolean; connection: { type: string; name: string } | null },
): boolean {
  if (!status.connected) return false;
  if (status.connection?.type === "wifi") return network.ssid === status.connection.name;
  return network.inUse;
}

// --- Time zone -----------------------------------------------------------------

/**
 * The zone the step starts on: the system's current zone, else the browser's
 * reported zone, else the first. The system comes first because a kiosk's
 * browser only knows the zone it started with: after a change it goes on
 * reporting the old one until it restarts, and the step would then open on
 * the old zone with its main button ready to set it back.
 */
export function defaultTimezone(zones: readonly string[], browserZone: string | undefined, systemZone: string | null): string | null {
  if (systemZone && zones.includes(systemZone)) return systemZone;
  if (browserZone && zones.includes(browserZone)) return browserZone;
  return zones[0] ?? null;
}

/**
 * The United States, Canada, Mexico and Puerto Rico, from the tz database's
 * own country table (zone1970.tab), less America/Panama, which that table
 * lists for one Canadian town. Names the system does not have are simply
 * never offered.
 */
const NORTH_AMERICA_TIMEZONES: ReadonlySet<string> = new Set([
  "America/Adak", "America/Anchorage", "America/Bahia_Banderas", "America/Boise", "America/Cambridge_Bay",
  "America/Cancun", "America/Chicago", "America/Chihuahua", "America/Ciudad_Juarez", "America/Dawson",
  "America/Dawson_Creek", "America/Denver", "America/Detroit", "America/Edmonton", "America/Fort_Nelson",
  "America/Glace_Bay", "America/Goose_Bay", "America/Halifax", "America/Hermosillo",
  "America/Indiana/Indianapolis", "America/Indiana/Knox", "America/Indiana/Marengo",
  "America/Indiana/Petersburg", "America/Indiana/Tell_City", "America/Indiana/Vevay",
  "America/Indiana/Vincennes", "America/Indiana/Winamac", "America/Inuvik", "America/Iqaluit",
  "America/Juneau", "America/Kentucky/Louisville", "America/Kentucky/Monticello", "America/Los_Angeles",
  "America/Matamoros", "America/Mazatlan", "America/Menominee", "America/Merida", "America/Metlakatla",
  "America/Mexico_City", "America/Moncton", "America/Monterrey", "America/New_York", "America/Nome",
  "America/North_Dakota/Beulah", "America/North_Dakota/Center", "America/North_Dakota/New_Salem",
  "America/Ojinaga", "America/Phoenix", "America/Puerto_Rico", "America/Rankin_Inlet", "America/Regina",
  "America/Resolute", "America/Sitka", "America/St_Johns", "America/Swift_Current", "America/Tijuana",
  "America/Toronto", "America/Vancouver", "America/Whitehorse", "America/Winnipeg", "America/Yakutat",
  "Pacific/Honolulu",
]);

/** European places the tz database files under another ocean. */
const EUROPE_TIMEZONES_ELSEWHERE: ReadonlySet<string> = new Set([
  "Atlantic/Azores", "Atlantic/Canary", "Atlantic/Faroe", "Atlantic/Madeira", "Atlantic/Reykjavik",
]);

/** The US, Canada, Mexico or Europe: the zones the step lists before "show every time zone". */
export function isNorthAmericaOrEuropeTimezone(zone: string): boolean {
  return zone.startsWith("Europe/") || NORTH_AMERICA_TIMEZONES.has(zone) || EUROPE_TIMEZONES_ELSEWHERE.has(zone);
}

/**
 * The zones the step lists, in the order it lists them. By default only
 * North America (the US, Canada, Mexico) and Europe (founder 2026-12-15):
 * the system knows about 500 zones, and a search for a common word used to
 * drown the right answer in places nobody meant. Every other zone is one tap
 * away (`showAll`), so no owner loses the ability to set theirs.
 *
 * The step shows only the first rows of this list until a search narrows it,
 * so the order matters: `keep` (the selected zone, the system's current one)
 * comes first and is listed wherever in the world it is, then the zones with
 * an everyday name (the ones most people want), then the rest.
 */
export function offeredTimezones(
  zones: readonly string[],
  showAll: boolean,
  keep: readonly (string | null | undefined)[] = [],
): string[] {
  const listed = showAll ? [...zones] : zones.filter((z) => isNorthAmericaOrEuropeTimezone(z) || keep.includes(z));
  const rank = (z: string) => (keep.includes(z) ? 0 : everydayTimezoneName(z) ? 1 : 2);
  // Array.prototype.sort is stable: zones of equal rank keep the system's order.
  return listed.sort((a, b) => rank(a) - rank(b));
}

/**
 * What people call their time zone or the place it covers, for the zones
 * where that differs from the tz database's city name. An owner thinks "Pacific time"; the database files
 * it under America/Los_Angeles and keeps "Pacific/" for islands. Shown beside
 * the zone and matched by the search.
 */
export const EVERYDAY_TIMEZONE_NAMES: Readonly<Record<string, string>> = {
  "America/New_York": "Eastern Time",
  "America/Detroit": "Eastern Time",
  "America/Chicago": "Central Time",
  "America/Denver": "Mountain Time",
  "America/Boise": "Mountain Time",
  "America/Phoenix": "Mountain Time, Arizona (no daylight saving)",
  "America/Los_Angeles": "Pacific Time",
  "America/Anchorage": "Alaska Time",
  "Pacific/Honolulu": "Hawaii Time",
  "America/Puerto_Rico": "Atlantic Time, Puerto Rico",
  // Canada and Mexico by place, not by a time name: several of these have
  // changed their daylight-saving rules, and "Pacific Time" beside a zone
  // that no longer keeps Los Angeles's clock would mislead.
  "America/Toronto": "Ontario, Quebec",
  "America/Winnipeg": "Manitoba",
  "America/Regina": "Saskatchewan",
  "America/Edmonton": "Alberta",
  "America/Vancouver": "British Columbia",
  "America/Halifax": "Nova Scotia, Atlantic Canada",
  "America/St_Johns": "Newfoundland",
  "America/Mexico_City": "Central Mexico",
  "America/Tijuana": "Baja California",
  "Europe/London": "UK time (GMT/BST)",
  "Europe/Dublin": "Ireland",
  "Europe/Lisbon": "Portugal, Western European Time",
  "Europe/Paris": "France, Central European Time",
  "Europe/Berlin": "Germany, Central European Time",
  "Europe/Madrid": "Spain, Central European Time",
  "Europe/Rome": "Italy, Central European Time",
  "Europe/Amsterdam": "Netherlands, Central European Time",
  "Europe/Brussels": "Belgium, Central European Time",
  "Europe/Zurich": "Switzerland, Central European Time",
  "Europe/Vienna": "Austria, Central European Time",
  "Europe/Stockholm": "Sweden, Central European Time",
  "Europe/Oslo": "Norway, Central European Time",
  "Europe/Copenhagen": "Denmark, Central European Time",
  "Europe/Warsaw": "Poland, Central European Time",
  "Europe/Prague": "Czechia, Central European Time",
  "Europe/Athens": "Greece, Eastern European Time",
  "Europe/Helsinki": "Finland, Eastern European Time",
  "Europe/Bucharest": "Romania, Eastern European Time",
  "Europe/Kyiv": "Ukraine, Eastern European Time",
  "Europe/Istanbul": "Turkey",
};

/**
 * The abbreviations people type for their zone ("PST", "ET", "CET"). Search
 * only, never shown. Each is what the runtime's own tz data calls that zone
 * in winter, in summer, or year-round, and a test holds the table to that
 * (setup-wizard.spec.ts), so a zone whose rules change cannot keep a stale
 * abbreviation unnoticed.
 */
export const TIMEZONE_ABBREVIATIONS: Readonly<Record<string, string>> = {
  "America/New_York": "ET EST EDT",
  "America/Detroit": "ET EST EDT",
  "America/Toronto": "ET EST EDT",
  "America/Chicago": "CT CST CDT",
  "America/Winnipeg": "CT CDT",
  "America/Regina": "CST",
  "America/Mexico_City": "CST",
  "America/Denver": "MT MST MDT",
  "America/Boise": "MT MST MDT",
  "America/Edmonton": "MT MDT",
  "America/Phoenix": "MST",
  "America/Los_Angeles": "PT PST PDT",
  "America/Tijuana": "PT PST PDT",
  "America/Vancouver": "PT PDT",
  "America/Anchorage": "AKT AKST AKDT",
  "Pacific/Honolulu": "HST",
  "America/Halifax": "AT AST ADT",
  "America/Puerto_Rico": "AST",
  "America/St_Johns": "NT NST NDT",
  "Europe/London": "GMT BST",
  "Europe/Dublin": "GMT",
  "Europe/Lisbon": "WET WEST",
  "Europe/Paris": "CET CEST",
  "Europe/Berlin": "CET CEST",
  "Europe/Madrid": "CET CEST",
  "Europe/Rome": "CET CEST",
  "Europe/Amsterdam": "CET CEST",
  "Europe/Brussels": "CET CEST",
  "Europe/Zurich": "CET CEST",
  "Europe/Vienna": "CET CEST",
  "Europe/Stockholm": "CET CEST",
  "Europe/Oslo": "CET CEST",
  "Europe/Copenhagen": "CET CEST",
  "Europe/Warsaw": "CET CEST",
  "Europe/Prague": "CET CEST",
  "Europe/Athens": "EET EEST",
  "Europe/Helsinki": "EET EEST",
  "Europe/Bucharest": "EET EEST",
  "Europe/Kyiv": "EET EEST",
};

/** The zone's abbreviations, lower-cased, for the search. */
function timezoneAbbreviations(zone: string): string[] {
  const listed = TIMEZONE_ABBREVIATIONS[zone];
  return listed ? listed.toLowerCase().split(" ") : [];
}

/** "Pacific Time" for America/Los_Angeles; null where the city name is all there is. */
export function everydayTimezoneName(zone: string): string | null {
  return EVERYDAY_TIMEZONE_NAMES[zone] ?? null;
}

/**
 * Case-insensitive search over zone names and their everyday names, where a
 * space matches `_` or `/` ("new york" → America/New_York, "pacific" →
 * America/Los_Angeles), and over abbreviations, which must match whole
 * ("pst" → America/Los_Angeles). Zones found by abbreviation come first:
 * "est" is also inside "Bucharest", and the owner who types it means Eastern.
 * Capped so the list stays short on a touchscreen.
 */
export function filterTimezones(zones: readonly string[], query: string, limit = 40): string[] {
  const terms = query.toLowerCase().split(/[\s_/]+/).filter(Boolean);
  if (terms.length === 0) return zones.slice(0, limit);
  const byAbbreviation: string[] = [];
  const byName: string[] = [];
  for (const zone of zones) {
    const name = `${zone} ${everydayTimezoneName(zone) ?? ""}`.toLowerCase();
    const abbreviations = timezoneAbbreviations(zone);
    if (!terms.every((t) => abbreviations.includes(t) || name.includes(t))) continue;
    (terms.some((t) => abbreviations.includes(t)) ? byAbbreviation : byName).push(zone);
  }
  return [...byAbbreviation, ...byName].slice(0, limit);
}

/** "3:42 PM" in that zone — so a wrong zone is obvious at a glance. */
export function formatTimeIn(timeZone: string, date: Date, locale?: string): string {
  try {
    return date.toLocaleTimeString(locale, { timeZone, hour: "numeric", minute: "2-digit" });
  } catch {
    return date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  }
}

/** 0–4 bars from nmcli's 0–100 signal. */
export function signalBars(signal: number): 0 | 1 | 2 | 3 | 4 {
  if (signal >= 75) return 4;
  if (signal >= 50) return 3;
  if (signal >= 25) return 2;
  if (signal > 0) return 1;
  return 0;
}
