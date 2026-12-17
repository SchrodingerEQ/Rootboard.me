import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { registerSystemRoutes } from "./system-routes";
import type { NetworkService } from "./services/networkService";
import type { PowerService } from "./services/powerService";

function fakeService(): NetworkService {
  return {
    status: vi.fn(async () => ({
      managed: true,
      connected: false,
      connection: null,
      hasWifiDevice: true,
      wifiEnabled: true,
      mayConnectByItself: true,
      uptimeSeconds: 10,
    })),
    scan: vi.fn(async () => ({ status: "ok" as const, networks: [] })),
    connect: vi.fn(async () => ({ status: "connected" as const })),
    forget: vi.fn(async () => ({ status: "forgotten" as const, removed: 1 })),
    listTimezones: vi.fn(async () => ({ managed: true as const, current: "UTC", zones: ["UTC"] })),
    setTimezone: vi.fn(async (tz: string) => ({ status: "set" as const, timezone: tz })),
  };
}

let server: Server;
let base: string;
let local: boolean;
let service: NetworkService;
let power: PowerService;
let updating: boolean;

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  local = true;
  service = fakeService();
  power = { readiness: vi.fn(async () => "ready" as const), start: vi.fn(async () => true) };
  updating = false;
  const app = express();
  app.use(express.json());
  registerSystemRoutes(app, {
    service,
    power,
    updateInProgress: () => updating,
    powerStartDelayMs: 0,
    isLocalRequest: () => local,
  });
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise((r) => server.close(r));
  vi.restoreAllMocks();
});

const post = (path: string, body: unknown) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("system routes", () => {
  test.each([
    ["/api/system/network/scan", {}],
    ["/api/system/network/connect", { ssid: "ExampleHome", password: "password1" }],
    ["/api/system/network/forget", { ssid: "ExampleHome" }],
    ["/api/system/timezone", { timezone: "UTC" }],
  ])("%s is refused from the LAN with 403 and does nothing", async (path, body) => {
    local = false;
    const res = await post(path, body);
    expect(res.status).toBe(403);
    expect(service.scan).not.toHaveBeenCalled();
    expect(service.connect).not.toHaveBeenCalled();
    expect(service.forget).not.toHaveBeenCalled();
    expect(service.setTimezone).not.toHaveBeenCalled();
  });

  test("read-only status and time zone stay open to the LAN", async () => {
    local = false;
    expect((await fetch(base + "/api/system/network/status")).status).toBe(200);
    expect((await fetch(base + "/api/system/timezone")).status).toBe(200);
  });

  test("the internet check runs only when asked", async () => {
    await fetch(base + "/api/system/network/status");
    expect(service.status).toHaveBeenLastCalledWith({ checkInternet: false, recheck: false });
    await fetch(base + "/api/system/network/status?internet=1");
    expect(service.status).toHaveBeenLastCalledWith({ checkInternet: true, recheck: false });
  });

  test("only the kiosk itself may ask for a fresh internet check", async () => {
    await fetch(base + "/api/system/network/status?internet=1&recheck=1");
    expect(service.status).toHaveBeenLastCalledWith({ checkInternet: true, recheck: true });
    local = false;
    await fetch(base + "/api/system/network/status?internet=1&recheck=1");
    expect(service.status).toHaveBeenLastCalledWith({ checkInternet: true, recheck: false });
  });

  test("connect hands SSID and password to the service and never echoes the password", async () => {
    const res = await post("/api/system/network/connect", { ssid: "ExampleHome", password: "correct horse" });
    expect(await res.json()).toEqual({ status: "connected" });
    expect(service.connect).toHaveBeenCalledWith("ExampleHome", "correct horse", { hidden: undefined });
  });

  test("a too-short password is the wrong-password sentence, without calling nmcli or echoing it", async () => {
    const res = await post("/api/system/network/connect", { ssid: "ExampleHome", password: "short" });
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ status: "failed", reason: "bad-password" });
    expect(text).not.toContain("short");
    expect(service.connect).not.toHaveBeenCalled();
  });

  test("an empty password connects to an open network", async () => {
    await post("/api/system/network/connect", { ssid: "Cafe", password: "" });
    expect(service.connect).toHaveBeenCalledWith("Cafe", undefined, { hidden: undefined });
  });

  test.each([[""], ["-x"], ["x".repeat(33)]])("SSID %j is rejected", async (ssid) => {
    expect((await post("/api/system/network/connect", { ssid })).status).toBe(400);
    expect(service.connect).not.toHaveBeenCalled();
  });

  test("a form POST from a web page in the kiosk's own browser is refused", async () => {
    const form = await fetch(base + "/api/system/network/connect", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "ssid=Evil&password=12345678",
    });
    expect(form.status).toBe(403);
    const crossSite = await fetch(base + "/api/system/timezone", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "cross-site" },
      body: JSON.stringify({ timezone: "UTC" }),
    });
    expect(crossSite.status).toBe(403);
    expect(service.connect).not.toHaveBeenCalled();
    expect(service.setTimezone).not.toHaveBeenCalled();
  });

  test("a failed scan is a 502, not an empty list", async () => {
    vi.mocked(service.scan).mockResolvedValueOnce({ status: "failed" });
    expect((await post("/api/system/network/scan", {})).status).toBe(502);
  });

  test("unmanaged systems answer 409", async () => {
    vi.mocked(service.setTimezone).mockResolvedValueOnce({ status: "unmanaged" });
    expect((await post("/api/system/timezone", { timezone: "UTC" })).status).toBe(409);
  });
});

describe("restart and turn off", () => {
  const ask = (body: unknown) => post("/api/system/power", body);

  test.each([["restart"], ["power-off"]] as const)("%s from the kiosk's own screen is started, after the answer", async (action) => {
    const res = await ask({ action });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "started" });
    await vi.waitFor(() => expect(power.start).toHaveBeenCalledWith(action));
    expect(power.start).toHaveBeenCalledTimes(1);
  });

  test("anything but the kiosk's own screen is refused with 403, and nothing is asked or started", async () => {
    local = false;
    expect((await ask({ action: "power-off" })).status).toBe(403);
    expect(power.readiness).not.toHaveBeenCalled();
    expect(power.start).not.toHaveBeenCalled();
  });

  test("a web page in the kiosk's own browser cannot do it either", async () => {
    const crossSite = await fetch(base + "/api/system/power", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "cross-site" },
      body: JSON.stringify({ action: "power-off" }),
    });
    expect(crossSite.status).toBe(403);
    expect(power.start).not.toHaveBeenCalled();
  });

  test.each([[{}], [{ action: "suspend" }], [{ action: "" }]])("body %j is rejected and nothing is started", async (body) => {
    expect((await ask(body)).status).toBe(400);
    expect(power.readiness).not.toHaveBeenCalled();
    expect(power.start).not.toHaveBeenCalled();
  });

  test("a unit without the permission step says so, points at the guide, and starts nothing", async () => {
    vi.mocked(power.readiness).mockResolvedValueOnce("not-permitted");
    const res = await ask({ action: "power-off" });
    expect(res.status).toBe(409);
    expect((await res.json()).message).toMatch(/isn't set up to restart or turn itself off.*install guide/i);
    expect(power.start).not.toHaveBeenCalled();
  });

  test("a computer whose power Rootboard does not manage says so and starts nothing", async () => {
    vi.mocked(power.readiness).mockResolvedValueOnce("unmanaged");
    const res = await ask({ action: "restart" });
    expect(res.status).toBe(409);
    expect((await res.json()).message).toMatch(/can't be restarted or turned off from Rootboard/i);
    expect(power.start).not.toHaveBeenCalled();
  });

  test("while an update is being installed it waits: nothing is asked or started", async () => {
    updating = true;
    const res = await ask({ action: "power-off" });
    expect(res.status).toBe(409);
    expect((await res.json()).message).toMatch(/update is being installed/i);
    expect(power.readiness).not.toHaveBeenCalled();
    expect(power.start).not.toHaveBeenCalled();
  });

  test("the answer is not held up by the restart itself", async () => {
    let finish: (accepted: boolean) => void = () => {};
    vi.mocked(power.start).mockImplementationOnce(() => new Promise<boolean>((resolve) => { finish = resolve; }));
    const res = await ask({ action: "restart" });
    expect(res.status).toBe(200);
    finish(true);
  });
});
