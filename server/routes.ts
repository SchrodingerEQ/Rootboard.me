import type { Express } from "express";
import express from "express";
import path from "path";
import fs from "fs";
import { createServer, type Server } from "http";
import { z } from "zod";
import { storage } from "./storage";
import { googleCalendarService, SIGNED_IN_LIST_MESSAGE } from "./services/googleCalendar";
import { checkForUpdate, applyUpdate, rollback, getUpdateStatus, getAvailableBackups } from "./services/updateService";
import { getWeather, getWeatherStatus } from "./services/weatherService";
import { lookupPostalCode } from "./services/weatherLookup";
import { readDashboardConfig, writeDashboardConfig } from "./services/configService";
import { discoverWidgets, resolveContainedPath } from "./services/widgetDiscovery";
import { networkService } from "./services/networkService";
import { powerService } from "./services/powerService";
import { registerSystemRoutes } from "./system-routes";
import { registerGoogleRoutes } from "./google-routes";
import { googleOAuthService } from "./services/googleOAuth";
import { kioskReturn } from "./services/kioskReturn";
import { writeClientFile } from "./services/googleOAuthClient";
import { pairingService as defaultPairingService, type PairingService } from "./services/pairingService";
import { getDiagnostics } from "./services/diagnosticsService";
import { createLanAuthGuard, isLocalRequest, isSameOriginJsonRequest, sendPairingRequired } from "./middleware/lanAuth";
import { logPrivate } from "./services/logRing";
import { APP_VERSION } from "@shared/version";
import { dashboardConfigSchema } from "@shared/dashboard-config";

// Shared request body schema for create/update event endpoints. Times come
// over the wire as ISO strings; coerce to Date so downstream code works
// with proper Date instances. Title is required and trimmed; everything
// else is optional / nullable.
const eventWriteBodySchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  description: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  startTime: z.coerce.date(),
  endTime: z.coerce.date(),
  isAllDay: z.boolean().optional().default(false),
}).refine((v) => v.endTime > v.startTime, {
  message: "endTime must be after startTime",
  path: ["endTime"],
});

const createEventBodySchema = eventWriteBodySchema.and(
  z.object({ calendarId: z.string().min(1, "calendarId is required") })
);

// Whole-blob app-state store backing the Chores and Dinner screens, plus
// per-widget state under the "widget:<id>" namespace (widget host, Phase 3).
// Keys are whitelisted (no arbitrary key writes) and values are size-capped
// since this DB lives on a Raspberry Pi. APP_STATE_MAX_LENGTH must stay below
// Express's 100 KB JSON body limit (server/index.ts); blobs are a few KB.
const APP_STATE_KEYS = new Set(['chores', 'dinner']);
const WIDGET_STATE_KEY_RE = /^widget:[a-z0-9][a-z0-9-]{1,40}$/;
const APP_STATE_MAX_LENGTH = 64_000;

function isValidStateKey(key: string): boolean {
  return APP_STATE_KEYS.has(key) || WIDGET_STATE_KEY_RE.test(key);
}

const appStateBodySchema = z.object({
  value: z.any().refine((v) => v !== undefined, { message: "value is required" }),
});

export interface RegisterRoutesOptions {
  /** Injected by tests; the server uses data/paired-devices.json. */
  pairing?: PairingService;
}

export async function registerRoutes(app: Express, options: RegisterRoutesOptions = {}): Promise<Server> {
  const pairing = options.pairing ?? defaultPairingService;

  // Must stay first: every /api route below sits behind it (lanAuth.ts).
  app.use("/api", createLanAuthGuard(pairing));

  // Version endpoint for update checking
  app.get("/api/version", (req, res) => {
    res.json({
      version: APP_VERSION,
      timestamp: new Date().toISOString()
    });
  });

  // Weather (Open-Meteo, cached server-side; { enabled: false } until a
  // location is set in Settings (dashboard.json `weather`) or, as the older
  // fallback, in .env — the client hides all weather UI then).
  app.get("/api/weather", async (req, res) => {
    res.json(await getWeather());
  });

  // Upstream health for Settings → System: when weather last updated and
  // the most recent failure reason (plain text + error code, no request data).
  app.get("/api/weather/status", (req, res) => {
    res.json(getWeatherStatus());
  });

  // Postal code → candidate places for Settings → System → Weather. A
  // server-side proxy so the kiosk UI never talks to a third host; only
  // runs when someone taps "Look up". Errors carry a generic message only.
  app.get("/api/weather/lookup", async (req, res) => {
    const result = await lookupPostalCode(fetch, req.query.postal, req.query.country);
    if (result.status === "bad-input") {
      return res.status(400).json({ message: "Enter a postal code and a two-letter country code" });
    }
    if (result.status === "unreachable") {
      return res.status(502).json({ message: "Couldn't reach the postal code lookup — check the internet connection" });
    }
    res.json({ candidates: result.candidates });
  });

  // Calendar events routes
  app.get("/api/calendar/events", async (req, res) => {
    try {
      // Accept either ?from&to (preferred, matches task wording) or the
      // legacy ?startDate&endDate. The client must pass a window so the
      // payload is trimmed to the visible date range instead of returning
      // every stored event.
      const fromParam = (req.query.from ?? req.query.startDate) as string | undefined;
      const toParam = (req.query.to ?? req.query.endDate) as string | undefined;

      if (!fromParam || !toParam) {
        return res.status(400).json({
          message: "from and to (or startDate and endDate) parameters are required"
        });
      }

      const start = new Date(fromParam);
      const end = new Date(toParam);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return res.status(400).json({
          message: "Invalid date format"
        });
      }

      const events = await storage.getCalendarEvents(start, end);
      res.json(events);
    } catch (error) {
      console.error('Failed to get calendar events:', error);
      res.status(500).json({ message: "Failed to fetch calendar events" });
    }
  });

  // Get list of available calendars
  app.get("/api/calendar/calendars", async (req, res) => {
    try {
      const calendars = await googleCalendarService.getCalendarList();
      const calendarInfo = calendars.map(calendar => ({
        id: calendar.id,
        summary: calendar.summary,
        primary: calendar.primary,
        backgroundColor: calendar.backgroundColor,
        foregroundColor: calendar.foregroundColor,
        selected: calendar.selected !== false, // Default to true unless explicitly false
        accessRole: calendar.accessRole
      }));
      res.json(calendarInfo);
    } catch (error) {
      console.error('Failed to get calendar list:', error);
      res.status(500).json({ message: "Failed to fetch calendar list" });
    }
  });

  // Unsubscribe (remove) a calendar from the service account's calendar list
  app.delete("/api/calendar/calendars/:calendarId", async (req, res) => {
    try {
      const calendarId = req.params.calendarId;
      if (!calendarId) {
        return res.status(400).json({ message: "calendarId is required" });
      }
      if (googleCalendarService.getAuthStatus().mode === "oauth") {
        return res.status(409).json({ message: SIGNED_IN_LIST_MESSAGE });
      }
      await googleCalendarService.unsubscribeFromCalendar(calendarId);
      // Purge all locally cached events for this calendar so they stop
      // appearing in views immediately, without waiting for the next sync.
      const removed = await storage.deleteCalendarEventsByCalendarNotIn(calendarId, []);
      console.log(`Purged ${removed} local events for removed calendar: ${logPrivate(calendarId)}`);
      res.json({ success: true });
    } catch (error) {
      console.error('Failed to unsubscribe from calendar:', error);
      res.status(500).json({ message: "Failed to remove calendar" });
    }
  });

  // Create a new event on Google Calendar (and mirror it locally so the UI
  // reflects the change immediately, without waiting for the next sync).
  app.post("/api/calendar/events", async (req, res) => {
    try {
      const parsed = createEventBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid event payload",
          errors: parsed.error.flatten(),
        });
      }
      const created = await googleCalendarService.createEvent(parsed.data);
      res.status(201).json(created);
    } catch (error) {
      console.error('Failed to create calendar event:', error);
      res.status(500).json({
        message: error instanceof Error ? error.message : "Failed to create event"
      });
    }
  });

  app.patch("/api/calendar/events/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ message: "Invalid event id" });
      }
      const parsed = eventWriteBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid event payload",
          errors: parsed.error.flatten(),
        });
      }
      const updated = await googleCalendarService.updateEvent(id, parsed.data);
      res.json(updated);
    } catch (error) {
      console.error('Failed to update calendar event:', error);
      const msg = error instanceof Error ? error.message : "Failed to update event";
      const status = msg.startsWith('Event not found') ? 404 : 500;
      res.status(status).json({ message: msg });
    }
  });

  app.delete("/api/calendar/events/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ message: "Invalid event id" });
      }
      await googleCalendarService.deleteEvent(id);
      res.status(204).send();
    } catch (error) {
      console.error('Failed to delete calendar event:', error);
      const msg = error instanceof Error ? error.message : "Failed to delete event";
      const status = msg.startsWith('Event not found') ? 404 : 500;
      res.status(status).json({ message: msg });
    }
  });

  app.post("/api/calendar/subscribe", async (req, res) => {
    const parsed = z.object({ calendarId: z.string().trim().min(1, "calendarId is required") }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.errors[0]?.message ?? "calendarId is required" });
    }
    try {
      const entry = await googleCalendarService.subscribeToCalendar(parsed.data.calendarId);
      res.status(201).json(entry);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to subscribe to calendar";
      const status = (msg.startsWith('Already subscribed') || msg === SIGNED_IN_LIST_MESSAGE) ? 409
        : (msg.startsWith('Calendar not found') || msg.includes("doesn't have permission")) ? 400
        : 500;
      res.status(status).json({ message: msg });
    }
  });

  app.post("/api/calendar/sync", async (req, res) => {
    try {
      const { startDate, endDate } = req.body;

      if (!startDate || !endDate) {
        return res.status(400).json({
          message: "startDate and endDate are required"
        });
      }

      const start = new Date(startDate);
      const end = new Date(endDate);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return res.status(400).json({
          message: "Invalid date format"
        });
      }

      const syncedEvents = await googleCalendarService.syncCalendarEvents(start, end);
      res.json({
        message: "Calendar events synced successfully",
        events: syncedEvents
      });
    } catch (error) {
      console.error('Failed to sync calendar events:', error);
      res.status(500).json({
        message: error instanceof Error ? error.message : "Failed to sync calendar events"
      });
    }
  });

  app.get("/api/calendar/sync-status", (req, res) => {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
    res.json(googleCalendarService.getSyncStatus());
  });

  app.get("/api/calendar/service-account-email", (req, res) => {
    const email = googleCalendarService.getServiceAccountEmail();
    if (!email) return res.status(404).json({ email: null });
    res.json({ email });
  });

  app.get("/api/calendar/auth-status", (req, res) => {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
    // `mode` and `email` added by brief 02; the first three keep their
    // meaning for every existing caller.
    const status = googleCalendarService.getAuthStatus();
    res.json({
      authenticated: status.authenticated,
      needsAuth: !status.authenticated,
      error: status.error,
      mode: status.mode,
      email: status.email,
      oauthClient: status.oauthClient,
    });
  });

  registerGoogleRoutes(app, {
    oauth: googleOAuthService,
    authStatus: () => googleCalendarService.getAuthStatus(),
    beginAccountChange: () => googleCalendarService.beginAccountChange(),
    saveClient: (value) => writeClientFile(value),
    clearSyncedEvents: () => storage.deleteAllCalendarEvents(),
    isLocalRequest,
    kioskReturn,
  });

  app.get("/api/update/check", async (req, res) => {
    try {
      const result = await checkForUpdate();
      res.json(result);
    } catch (error) {
      console.error('Update check failed:', error);
      res.status(500).json({ message: "Failed to check for updates" });
    }
  });

  app.get("/api/update/status", (req, res) => {
    res.json(getUpdateStatus());
  });

  // Kiosk only, and same-origin JSON only, so a web page open in the kiosk's
  // own browser cannot form-POST an update or a rollback.
  app.post("/api/update/apply", async (req, res) => {
    if (!isLocalRequest(req) || !isSameOriginJsonRequest(req)) {
      return res.status(403).json({ message: "Updates can only be started on the kiosk itself" });
    }
    try {
      res.json({ message: "Update started", status: "in-progress" });
      applyUpdate().catch(err => {
        console.error('Update failed:', err);
      });
    } catch (error) {
      console.error('Failed to start update:', error);
      res.status(500).json({ message: "Failed to start update" });
    }
  });

  app.post("/api/update/rollback", async (req, res) => {
    if (!isLocalRequest(req) || !isSameOriginJsonRequest(req)) {
      return res.status(403).json({ message: "Rollback can only be started on the kiosk itself" });
    }
    try {
      res.json({ message: "Rollback started", status: "in-progress" });
      rollback().catch(err => {
        console.error('Rollback failed:', err);
      });
    } catch (error) {
      console.error('Failed to start rollback:', error);
      res.status(500).json({ message: "Failed to start rollback" });
    }
  });

  app.get("/api/update/backups", (req, res) => {
    try {
      const backups = getAvailableBackups();
      res.json({ backups });
    } catch (error) {
      console.error('Failed to get backups:', error);
      res.status(500).json({ message: "Failed to get backups list" });
    }
  });

  // Diagnostics bundle (shared/diagnostics.ts). The guard lets an unpaired
  // LAN caller through to this one route; it gets the redacted view only.
  app.get("/api/system/diagnostics", async (req, res) => {
    const view = req.query.view === "full" ? "full" : "redacted";
    if (view === "full" && res.locals.apiAccess === "unpaired") {
      return sendPairingRequired(res);
    }
    try {
      res.set("Cache-Control", "no-store");
      res.json(await getDiagnostics(view));
    } catch (error) {
      console.error("Failed to build diagnostics:", error);
      res.status(500).json({ message: "Failed to build diagnostics" });
    }
  });

  // LAN pairing (pairingService.ts, decision 0020). Issuing and cancelling
  // a code is kiosk-screen only: the code must be read off the screen.
  app.post("/api/system/pairing-code", (req, res) => {
    if (!isLocalRequest(req)) {
      return res.status(403).json({ message: "A pairing code can only be shown on the kiosk screen" });
    }
    res.set("Cache-Control", "no-store");
    res.status(201).json(pairing.issueCode());
  });

  // Whether the code the kiosk is showing still works (it is cancelled by
  // 5 wrong tries, a newer code, a pairing or a restart). Never returns a code.
  app.get("/api/system/pairing-code", (req, res) => {
    if (!isLocalRequest(req)) {
      return res.status(403).json({ message: "Pairing codes can only be read on the kiosk screen" });
    }
    res.set("Cache-Control", "no-store");
    res.json({ active: typeof req.query.code === "string" && pairing.isCodeActive(req.query.code) });
  });

  app.delete("/api/system/pairing-code", (req, res) => {
    if (!isLocalRequest(req)) {
      return res.status(403).json({ message: "A pairing code can only be cancelled on the kiosk screen" });
    }
    pairing.cancelCode(typeof req.query.code === "string" ? req.query.code : undefined);
    res.status(204).send();
  });

  app.post("/api/pair", (req, res) => {
    const result = pairing.pair(req.body?.code, req.body?.name);
    switch (result.status) {
      case "paired":
        console.log(`Paired a new device: "${logPrivate(result.device.name)}"`);
        res.set("Cache-Control", "no-store");
        return res.status(201).json({ token: result.token, device: result.device });
      case "no-code":
        return res.status(410).json({ message: "No pairing code is showing. Open Settings → System → Pair a device on the kiosk." });
      case "expired":
        return res.status(410).json({ message: "That pairing code has expired. Show a new one on the kiosk." });
      case "wrong-code":
        return res.status(403).json({
          message: result.attemptsLeft > 0
            ? "Wrong pairing code"
            : "Wrong pairing code. Too many tries: that code no longer works, show a new one on the kiosk.",
          attemptsLeft: result.attemptsLeft,
        });
      case "bad-name":
        return res.status(400).json({ message: "name is required (1–64 characters)" });
      case "too-many-devices":
        return res.status(409).json({ message: "Too many paired devices. Revoke one in Settings → System → Pair a device." });
    }
  });

  app.get("/api/system/paired-devices", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ devices: pairing.listDevices() });
  });

  app.delete("/api/system/paired-devices/:id", (req, res) => {
    if (!pairing.revoke(req.params.id)) {
      return res.status(404).json({ message: "No paired device with that id" });
    }
    res.status(204).send();
  });

  // App-state key-value store (whole-JSON-blob persistence for the Chores
  // and Dinner screens). Same-origin kiosk UI endpoints, like the events
  // routes above — no localhost-only guard.
  app.get("/api/state/:key", async (req, res) => {
    const key = req.params.key;
    if (!isValidStateKey(key)) {
      return res.status(400).json({ message: `Unknown state key: ${key}` });
    }
    try {
      const raw = await storage.getAppState(key);
      res.json({ key, value: raw === null ? null : JSON.parse(raw) });
    } catch (error) {
      console.error(`Failed to get app state for key "${key}":`, error);
      res.status(500).json({ message: "Failed to fetch state" });
    }
  });

  app.put("/api/state/:key", async (req, res) => {
    const key = req.params.key;
    if (!isValidStateKey(key)) {
      return res.status(400).json({ message: `Unknown state key: ${key}` });
    }
    const parsed = appStateBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Invalid state payload",
        errors: parsed.error.flatten(),
      });
    }
    const serialized = JSON.stringify(parsed.data.value);
    if (serialized.length > APP_STATE_MAX_LENGTH) {
      return res.status(400).json({
        message: `State value too large (${serialized.length} chars, max ${APP_STATE_MAX_LENGTH})`,
      });
    }
    try {
      await storage.setAppState(key, serialized);
      res.json({ success: true });
    } catch (error) {
      console.error(`Failed to set app state for key "${key}":`, error);
      res.status(500).json({ message: "Failed to save state" });
    }
  });

  // Dashboard config (widget host, Phase 3): a single human-editable JSON
  // file the kiosk owner can SSH in and hand-edit. Same-origin kiosk UI
  // endpoint, like the routes above — no localhost-only guard.
  app.get("/api/config/dashboard", (req, res) => {
    const { config, source } = readDashboardConfig();
    res.json({ config, source });
  });

  app.put("/api/config/dashboard", (req, res) => {
    const parsed = dashboardConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Invalid dashboard config",
        errors: parsed.error.flatten(),
      });
    }
    // The schema drops a malformed `weather` instead of failing (so a bad
    // hand-edit never costs the layout); on a write that would silently
    // erase the saved location, so refuse it.
    if (req.body?.weather !== undefined && parsed.data.weather === undefined) {
      return res.status(400).json({ message: "Invalid weather location" });
    }
    // Same for the first-run wizard's completion record: dropping it would
    // bring the wizard back on the next boot.
    if (req.body?.setup !== undefined && parsed.data.setup === undefined) {
      return res.status(400).json({ message: "Invalid setup record" });
    }
    if (req.body?.update !== undefined && parsed.data.update === undefined) {
      return res.status(400).json({ message: "Invalid update channel" });
    }
    try {
      writeDashboardConfig(parsed.data);
      res.json({ success: true });
    } catch (error) {
      console.error("Failed to write dashboard config:", error);
      res.status(500).json({ message: "Failed to save dashboard config" });
    }
  });

  // Folder-drop community widgets (Phase 4): re-scan widgets/ on every
  // request (sideload a folder over SD card/SSH, then refresh the picker —
  // no restart needed). Same-origin kiosk UI endpoint, no localhost-only
  // guard, matching the other read routes above.
  app.get("/api/widgets", (req, res) => {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
    res.json(discoverWidgets());
  });

  // Serves sideloaded widget assets (entry scripts, icons) directly out of
  // widgets/<id>/. Containment is enforced three ways, in order: (1) the
  // realpath guard below, which resolves symlinks before deciding what's
  // "inside" widgets/ — express.static alone follows symlinks via fs.stat,
  // so a sideloaded folder containing e.g.
  // `widgets/evil/x -> ../../service-account.json` would otherwise be
  // served straight through on `GET /widgets/evil/x`, with no `..` ever
  // appearing in the URL for express.static's own traversal check to catch;
  // (2) express.static's own refusal to resolve a literal `..` in the
  // (non-symlink) path; (3) the manifest schema already rejecting `..`
  // segments in `entry`/`icon`. The realpath guard is the one that actually
  // covers the symlink case — the other two are defense in depth.
  app.use(
    "/widgets",
    (req, res, next) => {
      // Resolved per request, not cached at boot: widgets/ is sideloaded
      // content and may not exist yet when the server starts (see
      // widgetDiscovery.ts header) — a kiosk owner can drop it in later
      // without a restart.
      let widgetsRootReal: string;
      try {
        widgetsRootReal = fs.realpathSync(path.resolve("widgets"));
      } catch {
        return res.status(404).end();
      }

      const result = resolveContainedPath(widgetsRootReal, req.path);
      if (!result.ok) {
        if (result.reason === "forbidden") {
          // Real target resolves (often via a symlink) to somewhere outside
          // widgets/ — generic body, no detail about what was found.
          return res.status(403).json({ message: "Forbidden" });
        }
        // "not-found" and "bad-request" both collapse to a plain 404 so the
        // response shape doesn't tell an attacker which case it was.
        return res.status(404).end();
      }

      next();
    },
    express.static(path.resolve("widgets"), { index: false }),
  );

  // Wi-Fi and time zone for the first-run wizard (brief 03), and restart /
  // turn off (decision 0030): mutations localhost-only, like update/rollback
  // above. Every status but idle, complete and error means an update or a
  // roll-back is at work on the app's files.
  const UPDATE_BUSY_STATUSES: ReadonlySet<string> = new Set([
    "checking", "downloading", "backing-up", "extracting", "installing", "restarting", "rolling-back",
  ]);
  registerSystemRoutes(app, {
    service: networkService,
    power: powerService,
    updateInProgress: () => UPDATE_BUSY_STATUSES.has(getUpdateStatus().status),
    isLocalRequest,
  });

  const httpServer = createServer(app);
  return httpServer;
}
