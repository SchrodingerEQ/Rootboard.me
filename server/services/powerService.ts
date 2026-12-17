/**
 * Restart or turn off the computer the kiosk runs on (decision 0030).
 *
 * The app runs as an ordinary user, never root, and as a service it is not
 * the person sitting at the screen, so systemd asks for a password unless the
 * polkit rule in scripts/polkit/ allows it. Two steps, so the route can tell
 * the owner why nothing happened instead of failing after the fact:
 *
 *  - readiness() asks the login manager whether this user may do it with no
 *    password (CanReboot / CanPowerOff). It changes nothing.
 *  - start() asks systemd to do it. --no-ask-password: a service has nobody
 *    to answer a prompt, so a refusal must fail at once.
 *
 * execFile, never a shell (runCommand); the action is one of two fixed words.
 */

import type { PowerAction } from "@shared/system-power";
import { runCommand, type RunCommand } from "./networkService";

/** "not-permitted": the permission step of the install guide was not done.
 *  "unmanaged": no systemd login manager to ask, or the machine cannot do it. */
export type PowerReadiness = "ready" | "not-permitted" | "unmanaged";

const LOGIN_MANAGER = ["org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager"];
const CAN_METHOD: Record<PowerAction, string> = { restart: "CanReboot", "power-off": "CanPowerOff" };
const SYSTEMCTL_VERB: Record<PowerAction, string> = { restart: "reboot", "power-off": "poweroff" };

export function createPowerService(run: RunCommand = runCommand) {
  return {
    async readiness(action: PowerAction): Promise<PowerReadiness> {
      const asked = await run("busctl", ["call", ...LOGIN_MANAGER, CAN_METHOD[action]]);
      if (asked.missing) return "unmanaged";
      if (asked.code !== 0) {
        // The reason goes to the log: the screen only says power is managed elsewhere.
        console.error(`[power] the login manager could not be asked (exit ${asked.code ?? "none"}): ${asked.stderr.trim()}`);
        return "unmanaged";
      }
      // busctl prints the reply as a typed value: s "yes" | "challenge" | "no" | "na".
      if (/"yes"/.test(asked.stdout)) return "ready";
      if (/"challenge"/.test(asked.stdout)) return "not-permitted";
      return "unmanaged";
    },

    /** True when systemd accepted the request; the machine then goes down. */
    async start(action: PowerAction): Promise<boolean> {
      const asked = await run("systemctl", ["--no-ask-password", SYSTEMCTL_VERB[action]]);
      if (asked.code === 0) return true;
      // systemd's own words say why (a missing permission, another program blocking shutdown).
      console.error(`[power] systemctl ${SYSTEMCTL_VERB[action]} was refused (exit ${asked.code ?? "none"}): ${asked.stderr.trim()}`);
      return false;
    },
  };
}

export type PowerService = ReturnType<typeof createPowerService>;

export const powerService = createPowerService();
