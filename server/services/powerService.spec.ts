import { describe, expect, test } from "vitest";
import { createPowerService } from "./powerService";
import type { CommandResult, RunCommand } from "./networkService";

const result = (over: Partial<CommandResult>): CommandResult => ({
  code: 0,
  stdout: "",
  stderr: "",
  missing: false,
  timedOut: false,
  ...over,
});

/** A stand-in for the system: records every command and answers from `answers`. */
function system(answers: Record<string, Partial<CommandResult>>) {
  const calls: string[] = [];
  const run: RunCommand = async (file, args) => {
    calls.push([file, ...args].join(" "));
    return result(answers[file] ?? { missing: true, code: null });
  };
  return { run, calls };
}

describe("power service: may this user do it?", () => {
  test.each([
    ["restart", "CanReboot"],
    ["power-off", "CanPowerOff"],
  ] as const)("%s asks the login manager's %s, and 'yes' means ready", async (action, method) => {
    const sys = system({ busctl: { stdout: 's "yes"\n' } });
    expect(await createPowerService(sys.run).readiness(action)).toBe("ready");
    expect(sys.calls).toEqual([
      `busctl call org.freedesktop.login1 /org/freedesktop/login1 org.freedesktop.login1.Manager ${method}`,
    ]);
  });

  test("'challenge' (a password would be asked for) means the permission step was not done", async () => {
    const sys = system({ busctl: { stdout: 's "challenge"\n' } });
    expect(await createPowerService(sys.run).readiness("power-off")).toBe("not-permitted");
  });

  test.each([
    ["the machine cannot do it", { stdout: 's "na"\n' }],
    ["it is forbidden outright", { stdout: 's "no"\n' }],
    ["there is no login manager to ask", { code: 1, stderr: "Failed to connect to bus" }],
    ["busctl is not installed (a laptop, Windows)", { missing: true, code: null }],
  ] as const)("%s: power is managed outside Rootboard", async (_why, answer) => {
    const sys = system({ busctl: answer });
    expect(await createPowerService(sys.run).readiness("restart")).toBe("unmanaged");
  });

  test("asking never restarts or turns anything off", async () => {
    const sys = system({ busctl: { stdout: 's "yes"\n' }, systemctl: {} });
    const power = createPowerService(sys.run);
    await power.readiness("restart");
    await power.readiness("power-off");
    expect(sys.calls.some((c) => c.startsWith("systemctl"))).toBe(false);
  });
});

describe("power service: doing it", () => {
  test.each([
    ["restart", "systemctl --no-ask-password reboot"],
    ["power-off", "systemctl --no-ask-password poweroff"],
  ] as const)("%s runs '%s' and reports that systemd accepted", async (action, command) => {
    const sys = system({ systemctl: {} });
    expect(await createPowerService(sys.run).start(action)).toBe(true);
    expect(sys.calls).toEqual([command]);
  });

  test("a refusal from systemd is reported, not hidden", async () => {
    const sys = system({ systemctl: { code: 1, stderr: "Interactive authentication required." } });
    expect(await createPowerService(sys.run).start("power-off")).toBe(false);
  });
});
